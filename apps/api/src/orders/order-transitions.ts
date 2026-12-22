// A tabela de transições: por quais status o pedido passa, e o que cada ação exige.
//
//   CRIADO → PAGO → ACEITO → EM_PREPARO → PRONTO → A_CAMINHO → ENTREGUE
//
// O CANCELADO é a saída de emergência, e só até o entregador aceitar. O que não está na
// tabela não pode acontecer.
import { AppError } from '../errors/app-error.ts';
import type { OrderStatus } from '../generated/prisma/enums.ts';

type Transition = { from: OrderStatus[]; to: OrderStatus };

export const TRANSITIONS = {
  // O sistema, quando o pagamento é aprovado
  pay: { from: ['CRIADO'], to: 'PAGO' },
  // O cliente
  cancelByCustomer: { from: ['CRIADO', 'PAGO'], to: 'CANCELADO' },
  // A loja
  accept: { from: ['PAGO'], to: 'ACEITO' },
  reject: { from: ['PAGO'], to: 'CANCELADO' },
  startPreparing: { from: ['ACEITO'], to: 'EM_PREPARO' },
  markReady: { from: ['EM_PREPARO'], to: 'PRONTO' },
  cancelByStore: { from: ['ACEITO', 'EM_PREPARO', 'PRONTO'], to: 'CANCELADO' },
  // O entregador
  pickUp: { from: ['PRONTO'], to: 'A_CAMINHO' },
  deliver: { from: ['A_CAMINHO'], to: 'ENTREGUE' },
} satisfies Record<string, Transition>;

export type OrderAction = keyof typeof TRANSITIONS;

export const invalidTransition = (message: string) =>
  new AppError(409, 'INVALID_STATUS_TRANSITION', message);

/** Diz para qual status a ação leva, ou recusa se ela não vale para o status de agora. */
export function nextStatus(action: OrderAction, current: OrderStatus): OrderStatus {
  const { from, to }: Transition = TRANSITIONS[action];
  if (!from.includes(current)) {
    throw invalidTransition(`Não dá para fazer isto com o pedido no status ${current}.`);
  }
  return to;
}
