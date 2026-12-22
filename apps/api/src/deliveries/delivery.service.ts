// As entregas, do lado do entregador. As regras:
//   - só quem está disponível vê os pedidos prontos e aceita um;
//   - cada entregador leva um pedido por vez;
//   - cada pedido é de um entregador só: quem aceita primeiro, leva.
//
// Quem muda uma entrega trava sempre a pessoa antes do pedido. Se cada função travasse
// numa ordem, duas delas poderiam ficar paradas, uma esperando a outra (um "deadlock").
import { lockUser } from '../access/lock-user.ts';
import type { PrismaClient } from '../db/prisma.ts';
import { AppError } from '../errors/app-error.ts';
import type { Prisma } from '../generated/prisma/client.ts';
import type { DeliveryStatus } from '../generated/prisma/enums.ts';
import { lockOrder, moveOrder, orderNotFound, type LockedOrder } from '../orders/order-changes.ts';
import { invalidTransition } from '../orders/order-transitions.ts';
import { toAddress } from '../orders/order.service.ts';

const PROGRESS_STEP = 25;
const IN_PROGRESS: DeliveryStatus[] = ['ACEITA', 'RETIRADA'];

const deliveryFields = {
  status: true,
  progress: true,
  order: {
    select: {
      id: true,
      code: true,
      deliveryFeeCents: true,
      addressSnapshot: true,
      customer: { select: { name: true } },
      store: {
        select: { name: true, street: true, number: true, district: { select: { name: true } } },
      },
    },
  },
} satisfies Prisma.DeliverySelect;

type DeliveryRow = Prisma.DeliveryGetPayload<{ select: typeof deliveryFields }>;

/** A entrega que o entregador aceitou, com tudo o que ele precisa para chegar. */
function toDelivery({ status, progress, order }: DeliveryRow) {
  return {
    orderId: order.id,
    code: order.code,
    status,
    progress,
    feeCents: order.deliveryFeeCents,
    store: toStore(order.store),
    customer: { name: order.customer.name, address: toAddress(order.addressSnapshot) },
  };
}

/** O que aparece antes do aceite: do cliente, só o bairro. */
function toOffer({ order }: DeliveryRow) {
  return {
    orderId: order.id,
    code: order.code,
    feeCents: order.deliveryFeeCents,
    store: toStore(order.store),
    customerDistrict: toAddress(order.addressSnapshot).district,
  };
}

const toStore = ({ district, ...store }: DeliveryRow['order']['store']) => ({
  ...store,
  district: district.name,
});

export async function setAvailability(
  prisma: PrismaClient,
  courierId: string,
  isAvailable: boolean,
) {
  // Travar a pessoa também confere se a conta ainda existe.
  return prisma.$transaction(async (tx) => {
    await lockUser(tx, courierId);
    return tx.courierStatus.upsert({
      where: { courierId },
      create: { courierId, isAvailable },
      update: { isAvailable },
      select: { isAvailable: true },
    });
  });
}

/** A tela do entregador: se ele está disponível, a entrega de agora e os pedidos prontos. */
export async function getCourierBoard(prisma: PrismaClient, courierId: string) {
  const isAvailable = await isCourierAvailable(prisma, courierId);
  const current = await prisma.delivery.findFirst({
    where: { courierId, status: { in: IN_PROGRESS } },
    select: deliveryFields,
  });
  const offers = isAvailable
    ? await prisma.delivery.findMany({
        where: { status: 'AGUARDANDO_ENTREGADOR' },
        orderBy: [{ order: { createdAt: 'asc' } }, { id: 'asc' }],
        select: deliveryFields,
      })
    : [];
  return {
    isAvailable,
    currentDelivery: current && toDelivery(current),
    orders: offers.map(toOffer),
  };
}

export function acceptDelivery(prisma: PrismaClient, courierId: string, orderId: string) {
  return prisma.$transaction(async (tx) => {
    await lockUser(tx, courierId);
    if (!(await isCourierAvailable(tx, courierId))) {
      throw new AppError(409, 'COURIER_UNAVAILABLE', 'Fique disponível para aceitar entregas.');
    }
    const current = { courierId, status: { in: IN_PROGRESS } };
    if ((await tx.delivery.count({ where: current })) > 0) {
      throw new AppError(
        409,
        'COURIER_BUSY',
        'Você já tem uma entrega em andamento. Termine antes de aceitar outra.',
      );
    }

    // Dois entregadores ao mesmo tempo: o segundo espera aqui e já encontra o pedido aceito.
    const order = await lockOrder(tx, orderId, {});
    if (!order.delivery) throw orderNotFound(); // ainda não está pronto, ou foi cancelado
    if (order.delivery.status !== 'AGUARDANDO_ENTREGADOR') {
      throw new AppError(409, 'DELIVERY_ALREADY_TAKEN', 'Outro entregador já aceitou este pedido.');
    }
    return updateDelivery(tx, order.id, { courierId, status: 'ACEITA' });
  });
}

/** "Retirei": o entregador pegou o pedido na loja. */
export function pickUpDelivery(prisma: PrismaClient, courierId: string, orderId: string) {
  return changeDelivery(prisma, courierId, orderId, async (tx, order, delivery) => {
    checkStatus(delivery.status, 'ACEITA');
    await moveOrder(tx, order, 'pickUp', { actorId: courierId });
    return { status: 'RETIRADA' };
  });
}

/** Simula o caminho: cada clique anda 25%, até chegar. O app não sabe onde ninguém está. */
export function advanceDelivery(prisma: PrismaClient, courierId: string, orderId: string) {
  return changeDelivery(prisma, courierId, orderId, async (_tx, _order, delivery) => {
    checkStatus(delivery.status, 'RETIRADA');
    return { progress: Math.min(delivery.progress + PROGRESS_STEP, 100) };
  });
}

/** "Entreguei": termina a entrega e o pedido. */
export function finishDelivery(prisma: PrismaClient, courierId: string, orderId: string) {
  return changeDelivery(prisma, courierId, orderId, async (tx, order, delivery) => {
    checkStatus(delivery.status, 'RETIRADA');
    await moveOrder(tx, order, 'deliver', { actorId: courierId });
    return { status: 'ENTREGUE', progress: 100 };
  });
}

type DeliveryChange = Prisma.DeliveryUncheckedUpdateInput;

/** Trava a pessoa e o pedido, faz a mudança e devolve a entrega como ficou. */
function changeDelivery(
  prisma: PrismaClient,
  courierId: string,
  orderId: string,
  change: (
    tx: Prisma.TransactionClient,
    order: LockedOrder,
    delivery: NonNullable<LockedOrder['delivery']>,
  ) => Promise<DeliveryChange>,
) {
  return prisma.$transaction(async (tx) => {
    await lockUser(tx, courierId);
    // A entrega de outro entregador responde 404, igual a um pedido que não existe.
    const order = await lockOrder(tx, orderId, { delivery: { courierId } });
    return updateDelivery(tx, order.id, await change(tx, order, order.delivery!));
  });
}

async function updateDelivery(tx: Prisma.TransactionClient, orderId: string, data: DeliveryChange) {
  const row = await tx.delivery.update({ where: { orderId }, data, select: deliveryFields });
  return toDelivery(row);
}

function checkStatus(current: DeliveryStatus, wanted: DeliveryStatus): void {
  if (current !== wanted) {
    throw invalidTransition(`Não dá para fazer isto com a entrega no status ${current}.`);
  }
}

/** Quem nunca escolheu está indisponível. */
async function isCourierAvailable(tx: Prisma.TransactionClient, courierId: string) {
  const row = await tx.courierStatus.findUnique({ where: { courierId } });
  return row?.isAvailable ?? false;
}
