// O estado gravado e o estado efetivo do pedido.
//
// Duas mudanças acontecem só porque o tempo passou: o pagamento "demorar" é aprovado depois
// de 10 segundos, e o pedido sem pagamento é cancelado depois de 15 minutos. Ninguém clica
// em nada nessa hora, então o banco continua com o valor antigo.
//
// Em vez de um programa que fica olhando o relógio, a API faz a conta na hora de ler. Toda
// leitura passa por aqui, e por isso o cliente e a loja sempre veem a mesma coisa. O banco
// é atualizado na próxima vez que alguém mudar o pedido.
import type { OrderStatus, PaymentScenario, PaymentStatus } from '../generated/prisma/enums.ts';

export const SLOW_PAYMENT_MS = 10_000;
export const PAYMENT_DEADLINE_MS = 15 * 60_000;
export const EXPIRED_REASON = 'pagamento não concluído';

type PaymentState = {
  status: PaymentStatus;
  scenario: PaymentScenario;
  createdAt: Date;
  settledAt: Date | null;
};

type OrderState = {
  status: OrderStatus;
  cancelReason: string | null;
  createdAt: Date;
  payments: PaymentState[];
};

/** Uma mudança que o tempo já fez e que ainda não está no banco. */
export type PendingChange = { from: OrderStatus; to: OrderStatus; at: Date };

const after = (date: Date, ms: number) => new Date(date.getTime() + ms);

/** O pagamento "demorar" conta como aprovado assim que os 10 segundos passam. */
export function effectivePayment<Payment extends PaymentState>(
  payment: Payment,
  now: Date,
): Payment {
  const settledAt = after(payment.createdAt, SLOW_PAYMENT_MS);
  const isSettled =
    payment.scenario === 'DEMORAR' && payment.status === 'PENDENTE' && now >= settledAt;
  return isSettled ? { ...payment, status: 'APROVADO', settledAt } : payment;
}

/** O pedido como ele está neste momento, com a mudança que falta gravar, se houver uma. */
export function effectiveOrder<Order extends OrderState>(
  order: Order,
  now: Date,
): Order & { pendingChange: PendingChange | null } {
  const payments = order.payments.map((payment) => effectivePayment(payment, now));
  const current = { ...order, payments, pendingChange: null };
  if (order.status !== 'CRIADO') return current; // depois de pago, o tempo não muda mais nada

  const approved = payments.find(({ status }) => status === 'APROVADO');
  if (approved) {
    const at = approved.settledAt ?? approved.createdAt;
    return { ...current, status: 'PAGO', pendingChange: { from: 'CRIADO', to: 'PAGO', at } };
  }

  // Um pagamento em andamento segura o prazo: ele começou a tempo e vai ser aprovado.
  const isWaiting = payments.some(({ status }) => status === 'PENDENTE');
  const deadline = after(order.createdAt, PAYMENT_DEADLINE_MS);
  if (isWaiting || now < deadline) return current;
  return {
    ...current,
    status: 'CANCELADO',
    cancelReason: EXPIRED_REASON,
    // A hora do cancelamento é a do prazo, e não a de quem abriu a página depois.
    pendingChange: { from: 'CRIADO', to: 'CANCELADO', at: deadline },
  };
}

export const effectiveStatus = (order: OrderState, now: Date): OrderStatus =>
  effectiveOrder(order, now).status;
