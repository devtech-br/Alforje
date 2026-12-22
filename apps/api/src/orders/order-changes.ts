// O caminho único para mudar um pedido. Toda mudança segue os mesmos passos:
//   1. travar o pedido, para ninguém mais mexer nele ao mesmo tempo;
//   2. gravar o que o tempo já mudou (veja order-state/effective-order.ts);
//   3. conferir a tabela de transições;
//   4. gravar o status novo e uma linha no histórico.
import { AppError } from '../errors/app-error.ts';
import type { Prisma } from '../generated/prisma/client.ts';
import { effectiveOrder } from '../order-state/effective-order.ts';
import { isId } from '../validation/id.ts';
import { nextStatus, type OrderAction } from './order-transitions.ts';

const lockedFields = {
  id: true,
  status: true,
  cancelReason: true,
  createdAt: true,
  payments: { orderBy: { createdAt: 'asc' } },
  delivery: true,
} satisfies Prisma.OrderSelect;

export type LockedOrder = Awaited<ReturnType<typeof lockOrder>>;

/** De quem o pedido precisa ser: do cliente, da loja ou do entregador. */
type OrderOwner = Pick<Prisma.OrderWhereInput, 'customerId' | 'store' | 'delivery'>;

/**
 * Trava o pedido até o fim da transação e devolve como ele está agora. O pedido de outra
 * pessoa dá a mesma resposta de um que não existe.
 */
export async function lockOrder(tx: Prisma.TransactionClient, id: string, owner: OrderOwner) {
  if (isId(id)) await tx.$queryRaw`SELECT id FROM orders WHERE id = ${id}::uuid FOR UPDATE`;
  // A leitura vem depois da trava: antes, ela poderia trazer um valor que já mudou.
  const row = isId(id)
    ? await tx.order.findFirst({ where: { ...owner, id }, select: lockedFields })
    : null;
  if (!row) throw orderNotFound();

  // A hora também é a de depois da espera, para o histórico nunca andar para trás.
  const now = new Date();
  const order = effectiveOrder(row, now);
  if (order.pendingChange) await savePendingChange(tx, order);
  return { ...order, now };
}

export const orderNotFound = () => new AppError(404, 'NOT_FOUND', 'Pedido não encontrado.');

type MoveOptions = {
  /** Quem fez a mudança, ou null quando foi o sistema. */
  actorId: string | null;
  cancelReason?: string;
};

/** Leva o pedido para o próximo status, se a tabela permitir. */
export async function moveOrder(
  tx: Prisma.TransactionClient,
  order: LockedOrder,
  action: OrderAction,
  { actorId, cancelReason }: MoveOptions,
): Promise<void> {
  const to = nextStatus(action, order.status);
  await tx.order.update({
    where: { id: order.id },
    data: {
      status: to,
      ...(cancelReason && { cancelReason }),
      statusEvents: { create: { from: order.status, to, actorId, at: order.now } },
    },
  });
  if (to === 'CANCELADO') await undoPaymentAndDelivery(tx, order.id);
}

/** Pedido cancelado devolve o dinheiro (de mentira) e deixa de esperar um entregador. */
async function undoPaymentAndDelivery(tx: Prisma.TransactionClient, orderId: string) {
  await tx.payment.updateMany({
    where: { orderId, status: 'APROVADO' },
    data: { status: 'ESTORNADO' },
  });
  await tx.delivery.deleteMany({ where: { orderId } });
}

async function savePendingChange(
  tx: Prisma.TransactionClient,
  order: ReturnType<typeof effectiveOrder<Prisma.OrderGetPayload<{ select: typeof lockedFields }>>>,
) {
  for (const { id, status, settledAt } of order.payments) {
    if (status !== 'APROVADO') continue;
    await tx.payment.update({ where: { id }, data: { status, settledAt } });
  }
  await tx.order.update({
    where: { id: order.id },
    data: {
      status: order.status,
      cancelReason: order.cancelReason,
      // Sem actorId: quem mudou foi o relógio.
      statusEvents: { create: order.pendingChange! },
    },
  });
}
