// Os pedidos de um cliente: fechar, ver e cancelar.
import { lockUser } from '../access/lock-user.ts';
import { findOwnAddress } from '../addresses/address.service.ts';
import { cartSubtotalCents, estimateDelivery, loadCart } from '../cart/cart.service.ts';
import type { PrismaClient } from '../db/prisma.ts';
import { AppError } from '../errors/app-error.ts';
import type { Prisma } from '../generated/prisma/client.ts';
import { effectiveOrder } from '../order-state/effective-order.ts';
import { isOpenAt } from '../stores/opening-hours.ts';
import { isId } from '../validation/id.ts';
import { toPagination, toSkipAndTake, type PageInput } from '../validation/page.ts';
import { lockOrder, moveOrder, orderNotFound } from './order-changes.ts';
import { newOrderCode } from './order-code.ts';

const CANCELLED_BY_CUSTOMER = 'cancelado pelo cliente';
const MINUTE_MS = 60_000;

export const orderItems = {
  select: { nameSnapshot: true, unitPriceCents: true, quantity: true, note: true },
  orderBy: [{ nameSnapshot: 'asc' }, { id: 'asc' }],
} satisfies Prisma.Order$itemsArgs;

export const orderPayments = {
  select: { id: true, status: true, scenario: true, createdAt: true, settledAt: true },
  orderBy: { createdAt: 'asc' },
} satisfies Prisma.Order$paymentsArgs;

const orderFields = {
  id: true,
  code: true,
  status: true,
  store: { select: { name: true, slug: true } },
  items: orderItems,
  addressSnapshot: true,
  subtotalCents: true,
  deliveryFeeCents: true,
  totalCents: true,
  etaMinutes: true,
  cancelReason: true,
  createdAt: true,
  statusEvents: {
    select: { from: true, to: true, at: true },
    // Dois eventos no mesmo milésimo ficam na ordem em que o pedido passa por eles.
    orderBy: [{ at: 'asc' }, { to: 'asc' }],
  },
  payments: orderPayments,
  delivery: { select: { status: true, progress: true } },
  review: { select: { storeRating: true, deliveryRating: true, comment: true, createdAt: true } },
} satisfies Prisma.OrderSelect;

type OrderRow = Prisma.OrderGetPayload<{ select: typeof orderFields }>;
type ItemRow = Prisma.OrderItemGetPayload<typeof orderItems>;

export const toItem = ({ nameSnapshot, ...item }: ItemRow) => ({ name: nameSnapshot, ...item });

/** O endereço copiado no pedido. As posições x e y só servem para as contas da entrega. */
export function toAddress(snapshot: Prisma.JsonValue) {
  const { district, street, number, complement } = snapshot as Record<string, string | null>;
  return { district, street, number, complement: complement ?? null };
}

/** Do banco para a resposta, já com o que o tempo mudou. */
function toOrder(row: OrderRow) {
  const { pendingChange, statusEvents, addressSnapshot, items, ...order } = effectiveOrder(
    row,
    new Date(),
  );
  const history = pendingChange ? [...statusEvents, pendingChange] : statusEvents;
  const paidAt = history.find(({ to }) => to === 'PAGO')?.at;
  return {
    ...order,
    items: items.map(toItem),
    address: toAddress(addressSnapshot),
    history,
    // A previsão conta a partir do pagamento. Um pedido cancelado não vai chegar.
    expectedAt:
      paidAt && order.status !== 'CANCELADO'
        ? new Date(paidAt.getTime() + order.etaMinutes * MINUTE_MS)
        : null,
  };
}

/** Transforma o carrinho em pedido. Ou acontece tudo, ou não acontece nada. */
export function createOrder(prisma: PrismaClient, customerId: string, addressId: string) {
  return prisma.$transaction(async (tx) => {
    // Com a pessoa travada, o segundo de dois cliques juntos já encontra o carrinho vazio.
    await lockUser(tx, customerId);
    const address = await findOwnAddress(tx, customerId, addressId);
    const cart = await loadCart(tx, customerId);
    const { store, items, delivery } = checkCart(cart, address);
    const subtotalCents = cartSubtotalCents(items);
    const district = await tx.district.findUniqueOrThrow({ where: { id: address.districtId } });

    const now = new Date();
    const { street, number, complement, x, y } = address;
    const order = await tx.order.create({
      data: {
        code: await newOrderCode(tx),
        customerId,
        storeId: store.id,
        addressSnapshot: { district: district.name, street, number, complement, x, y },
        subtotalCents,
        deliveryFeeCents: delivery.feeCents,
        totalCents: subtotalCents + delivery.feeCents,
        etaMinutes: delivery.etaMinutes,
        createdAt: now,
        // O nome e o preço são copiados: daqui em diante, o cardápio pode mudar à vontade.
        items: {
          create: items.map(({ menuItem, quantity, note }) => ({
            nameSnapshot: menuItem.name,
            unitPriceCents: menuItem.priceCents,
            quantity,
            note,
          })),
        },
        statusEvents: { create: { to: 'CRIADO', actorId: customerId, at: now } },
      },
      select: orderFields,
    });
    await tx.cart.delete({ where: { customerId } });
    return toOrder(order);
  });
}

type LoadedCart = Awaited<ReturnType<typeof loadCart>>;

/** As regras para fechar o pedido. Cada uma tem o seu código, para o site saber o que dizer. */
function checkCart(cart: LoadedCart, address: { x: number; y: number }) {
  if (!cart) throw new AppError(409, 'CART_EMPTY', 'O seu carrinho está vazio.');
  const { store, items, unavailable } = cart;
  if (unavailable.length > 0) {
    // Fechar sem estes itens seria decidir pela pessoa. Ela revê o carrinho e tenta de novo.
    const names = unavailable.map(({ menuItem }) => menuItem.name).join(', ');
    throw new AppError(
      409,
      'CART_ITEMS_UNAVAILABLE',
      `Ficou indisponível: ${names}. Confira o carrinho antes de fechar o pedido.`,
    );
  }
  if (!isOpenAt(store.openingHours, new Date())) {
    throw new AppError(409, 'STORE_CLOSED', 'A loja está fechada agora.');
  }
  if (cartSubtotalCents(items) < store.minOrderCents) {
    throw new AppError(409, 'BELOW_MIN_ORDER', 'O pedido não chegou ao valor mínimo da loja.');
  }
  const delivery = estimateDelivery(store, address);
  if (!delivery.isInsideRadius) {
    throw new AppError(409, 'OUT_OF_DELIVERY_AREA', 'A loja não entrega neste endereço.');
  }
  return { store, items, delivery };
}

export async function listOrders(prisma: PrismaClient, customerId: string, page: PageInput) {
  const [total, rows] = await prisma.$transaction([
    prisma.order.count({ where: { customerId } }),
    prisma.order.findMany({
      where: { customerId },
      orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
      ...toSkipAndTake(page),
      select: {
        id: true,
        code: true,
        status: true,
        store: { select: { name: true, slug: true } },
        totalCents: true,
        cancelReason: true,
        createdAt: true,
        payments: orderPayments,
      },
    }),
  ]);
  const now = new Date();
  return {
    orders: rows.map((row) => {
      const { id, code, status, store, totalCents, createdAt } = effectiveOrder(row, now);
      return { id, code, status, store, totalCents, createdAt };
    }),
    pagination: toPagination(page, total),
  };
}

export async function getOrder(
  prisma: Prisma.TransactionClient,
  customerId: string,
  orderId: string,
) {
  const row = isId(orderId)
    ? await prisma.order.findFirst({ where: { id: orderId, customerId }, select: orderFields })
    : null;
  if (!row) throw orderNotFound();
  return toOrder(row);
}

export function cancelOrder(prisma: PrismaClient, customerId: string, orderId: string) {
  return prisma.$transaction(async (tx) => {
    const order = await lockOrder(tx, orderId, { customerId });
    // Sem esta espera, o pagamento seria aprovado num pedido que já não existe mais.
    if (order.payments.some(({ status }) => status === 'PENDENTE')) {
      throw new AppError(
        409,
        'PAYMENT_IN_PROGRESS',
        'O pagamento está em andamento. Espere terminar para cancelar.',
      );
    }
    await moveOrder(tx, order, 'cancelByCustomer', {
      actorId: customerId,
      cancelReason: CANCELLED_BY_CUSTOMER,
    });
    return getOrder(tx, customerId, orderId);
  });
}
