// Os pedidos vistos pela loja: o quadro, o resumo do dia e as mudanças de status.
import type { PrismaClient } from '../db/prisma.ts';
import type { Prisma } from '../generated/prisma/client.ts';
import type { OrderStatus } from '../generated/prisma/enums.ts';
import { effectiveOrder, effectiveStatus } from '../order-state/effective-order.ts';
import { findMyStoreId } from '../stores/my-store.service.ts';
import { brasiliaDay } from '../dates/brasilia-day.ts';
import { lockOrder, moveOrder } from './order-changes.ts';
import { invalidTransition, type OrderAction } from './order-transitions.ts';
import { orderItems, orderPayments, toItem } from './order.service.ts';

/** As colunas do quadro: novos, em preparo (os dois do meio) e prontos. */
const BOARD_STATUSES: OrderStatus[] = ['PAGO', 'ACEITO', 'EM_PREPARO', 'PRONTO'];

// A loja vê quem pediu e o que pediu. O endereço fica com o entregador, que precisa dele.
const storeOrderFields = {
  id: true,
  code: true,
  status: true,
  customer: { select: { name: true } },
  items: orderItems,
  subtotalCents: true,
  deliveryFeeCents: true,
  totalCents: true,
  cancelReason: true,
  createdAt: true,
  payments: orderPayments,
  delivery: { select: { status: true } },
} satisfies Prisma.OrderSelect;

type StoreOrderRow = Prisma.OrderGetPayload<{ select: typeof storeOrderFields }>;

function toStoreOrder(row: StoreOrderRow, now: Date) {
  const { customer, items, delivery, ...order } = effectiveOrder(row, now);
  return {
    id: order.id,
    code: order.code,
    status: order.status,
    customerName: customer.name,
    items: items.map(toItem),
    subtotalCents: order.subtotalCents,
    deliveryFeeCents: order.deliveryFeeCents,
    totalCents: order.totalCents,
    cancelReason: order.cancelReason,
    createdAt: order.createdAt,
    deliveryStatus: delivery?.status ?? null,
  };
}

/** O quadro da loja, do pedido mais antigo para o mais novo: quem chegou antes, sai antes. */
export async function listStoreOrders(prisma: PrismaClient, ownerId: string) {
  const storeId = await findMyStoreId(prisma, ownerId);
  const rows = await prisma.order.findMany({
    where: {
      storeId,
      OR: [
        { status: { in: BOARD_STATUSES } },
        // O pagamento "demorar" pode já ter sido aprovado sem o banco saber.
        { status: 'CRIADO', payments: { some: { status: 'PENDENTE' } } },
      ],
    },
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    select: storeOrderFields,
  });
  const now = new Date();
  return rows
    .map((row) => toStoreOrder(row, now))
    .filter(({ status }) => BOARD_STATUSES.includes(status));
}

/**
 * O resumo dos pedidos feitos hoje, no dia de Brasília. Só conta o que foi pago e não foi
 * cancelado. O faturamento é a soma dos itens: a taxa de entrega não é da loja.
 */
export async function getDaySummary(prisma: PrismaClient, ownerId: string) {
  const storeId = await findMyStoreId(prisma, ownerId);
  const now = new Date();
  const { date, start, end } = brasiliaDay(now);
  const { ratingAvg, ratingCount } = await prisma.store.findUniqueOrThrow({
    where: { id: storeId },
  });
  const rows = await prisma.order.findMany({
    where: { storeId, createdAt: { gte: start, lt: end } },
    select: {
      status: true,
      cancelReason: true,
      createdAt: true,
      subtotalCents: true,
      payments: orderPayments,
    },
  });
  const sold = rows.filter((row) => !['CRIADO', 'CANCELADO'].includes(effectiveStatus(row, now)));
  return {
    date,
    orderCount: sold.length,
    revenueCents: sold.reduce((sum, { subtotalCents }) => sum + subtotalCents, 0),
    ratingAvg,
    ratingCount,
  };
}

type StoreAction = Extract<
  OrderAction,
  'accept' | 'reject' | 'startPreparing' | 'markReady' | 'cancelByStore'
>;

export function changeStoreOrder(
  prisma: PrismaClient,
  ownerId: string,
  orderId: string,
  action: StoreAction,
  cancelReason?: string,
) {
  return prisma.$transaction(async (tx) => {
    const order = await lockOrder(tx, orderId, { store: { ownerId } });
    if (
      action === 'cancelByStore' &&
      order.delivery &&
      order.delivery.status !== 'AGUARDANDO_ENTREGADOR'
    ) {
      throw invalidTransition('Um entregador já aceitou este pedido. Não dá mais para cancelar.');
    }
    await moveOrder(tx, order, action, { actorId: ownerId, cancelReason });
    // A entrega nasce quando a comida fica pronta: a partir daí, os entregadores a veem.
    if (action === 'markReady') await tx.delivery.create({ data: { orderId: order.id } });

    const row = await tx.order.findUniqueOrThrow({
      where: { id: order.id },
      select: storeOrderFields,
    });
    return toStoreOrder(row, order.now);
  });
}
