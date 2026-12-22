// O pagamento simulado. Nenhum dinheiro existe: o cliente escolhe o que vai acontecer.
//
// Cada tentativa é uma linha nova, e nunca há duas valendo ao mesmo tempo. A chave de
// idempotência resolve o clique duplo: "idempotente" é o que dá o mesmo resultado feito uma
// ou mais vezes. A mesma chave devolve a mesma tentativa, em vez de cobrar de novo.
import type { PrismaClient } from '../db/prisma.ts';
import { AppError } from '../errors/app-error.ts';
import { Prisma } from '../generated/prisma/client.ts';
import type { PaymentScenario, PaymentStatus } from '../generated/prisma/enums.ts';
import { effectivePayment } from '../order-state/effective-order.ts';
import { lockOrder, moveOrder } from '../orders/order-changes.ts';
import { nextStatus } from '../orders/order-transitions.ts';

const UNIQUE_VIOLATION = 'P2002'; // código do Prisma para "este valor já existe"

/** Como a tentativa nasce. O "demorar" fica pendente, e o tempo aprova (veja order-state/). */
const FIRST_STATUS: Record<PaymentScenario, PaymentStatus> = {
  APROVAR: 'APROVADO',
  RECUSAR: 'RECUSADO',
  ERRO: 'ERRO',
  DEMORAR: 'PENDENTE',
};

const paymentFields = {
  id: true,
  status: true,
  scenario: true,
  createdAt: true,
  settledAt: true,
} satisfies Prisma.PaymentSelect;

type PaymentInput = {
  customerId: string;
  orderId: string;
  scenario: PaymentScenario;
  idempotencyKey: string;
};

/** Tenta pagar o pedido. O isNew diz se a tentativa nasceu agora ou se já existia. */
export async function payOrder(prisma: PrismaClient, input: PaymentInput) {
  const { customerId, orderId, scenario, idempotencyKey } = input;
  try {
    return await prisma.$transaction(async (tx) => {
      const order = await lockOrder(tx, orderId, { customerId });

      // Antes de qualquer regra: o segundo clique recebe a resposta do primeiro, mesmo que
      // o pedido já tenha mudado de status por causa dele.
      const previous = await tx.payment.findUnique({
        where: { idempotencyKey },
        select: { ...paymentFields, orderId: true },
      });
      if (previous) {
        const { orderId: previousOrderId, ...payment } = previous;
        if (previousOrderId !== order.id || payment.scenario !== scenario) throw keyReused();
        return { payment: effectivePayment(payment, order.now), isNew: false };
      }

      checkNoOtherPayment(order.payments);
      nextStatus('pay', order.status); // recusa o pedido cancelado, em qualquer cenário

      const status = FIRST_STATUS[scenario];
      const payment = await tx.payment.create({
        data: {
          orderId: order.id,
          scenario,
          status,
          idempotencyKey,
          createdAt: order.now,
          settledAt: status === 'PENDENTE' ? null : order.now,
        },
        select: paymentFields,
      });
      if (status === 'APROVADO') await moveOrder(tx, order, 'pay', { actorId: null });
      return { payment, isNew: true };
    });
  } catch (erro) {
    // A mesma chave em dois pedidos ao mesmo tempo: cada um trava o seu, e quem percebe a
    // repetição é o banco, porque a coluna é única.
    const isRepeated =
      erro instanceof Prisma.PrismaClientKnownRequestError && erro.code === UNIQUE_VIOLATION;
    throw isRepeated ? keyReused() : erro;
  }
}

function checkNoOtherPayment(payments: { status: PaymentStatus }[]): void {
  const has = (wanted: PaymentStatus) => payments.some(({ status }) => status === wanted);
  if (has('APROVADO')) {
    throw new AppError(409, 'PAYMENT_IN_PROGRESS', 'Este pedido já foi pago.');
  }
  if (has('PENDENTE')) {
    throw new AppError(
      409,
      'PAYMENT_IN_PROGRESS',
      'Já existe um pagamento em andamento. Espere ele terminar.',
    );
  }
}

const keyReused = () =>
  new AppError(
    409,
    'IDEMPOTENCY_KEY_REUSED',
    'Esta chave já foi usada em outro pagamento. Crie uma nova para cada tentativa.',
  );
