// Fábricas de teste: criam no banco o mínimo para um teste rodar, já com valores válidos.
// O teste informa só o que importa para ele: createMenuItem(prisma, { priceCents: 500 }).
//
// Elas gravam direto pelo Prisma, sem passar pelas regras da API. Assim, o teste de uma
// parte do app não quebra por causa de um erro em outra.
import { randomUUID } from 'node:crypto';
import type { PrismaClient } from '../../src/db/prisma.ts';
import type { Prisma } from '../../src/generated/prisma/client.ts';

/** Um texto que nunca se repete, para os campos que são únicos no banco. */
const unique = () => randomUUID().slice(0, 8);

export function createUser(
  prisma: PrismaClient,
  data: Partial<Prisma.UserUncheckedCreateInput> = {},
) {
  return prisma.user.create({
    data: {
      name: 'Pessoa de Teste',
      email: `pessoa-${unique()}@example.com`,
      passwordHash: 'hash-de-mentira',
      ...data,
    },
  });
}

export function createDistrict(
  prisma: PrismaClient,
  data: Partial<Prisma.DistrictUncheckedCreateInput> = {},
) {
  return prisma.district.create({ data: { name: `Bairro ${unique()}`, x: 6, y: 6, ...data } });
}

export async function createAddress(
  prisma: PrismaClient,
  data: Partial<Prisma.AddressUncheckedCreateInput> = {},
) {
  return prisma.address.create({
    data: {
      userId: data.userId ?? (await createUser(prisma)).id,
      districtId: data.districtId ?? (await createDistrict(prisma)).id,
      street: 'Rua de Teste',
      number: '10',
      x: 6,
      y: 6,
      ...data,
    },
  });
}

export async function createStore(
  prisma: PrismaClient,
  data: Partial<Prisma.StoreUncheckedCreateInput> = {},
) {
  return prisma.store.create({
    data: {
      ownerId: data.ownerId ?? (await createUser(prisma, { role: 'STORE_OWNER' })).id,
      districtId: data.districtId ?? (await createDistrict(prisma)).id,
      name: 'Loja de Teste',
      slug: `loja-${unique()}`,
      category: 'LANCHES',
      street: 'Rua da Loja',
      number: '1',
      x: 6,
      y: 6,
      deliveryRadiusKm: 5,
      minOrderCents: 0,
      avgPrepMinutes: 20,
      status: 'ATIVA',
      ...data,
    },
  });
}

/** Deixa a loja sempre aberta: dois turnos de 12 horas em cada dia da semana. */
export function openAllWeek(prisma: PrismaClient, storeId: string) {
  return prisma.openingHour.createMany({
    data: [0, 1, 2, 3, 4, 5, 6].flatMap((weekday) => [
      { storeId, weekday, opensAt: '00:00', closesAt: '12:00' },
      { storeId, weekday, opensAt: '12:00', closesAt: '00:00' },
    ]),
  });
}

export async function createMenuCategory(
  prisma: PrismaClient,
  data: Partial<Prisma.MenuCategoryUncheckedCreateInput> = {},
) {
  return prisma.menuCategory.create({
    data: {
      storeId: data.storeId ?? (await createStore(prisma)).id,
      name: `Categoria ${unique()}`,
      ...data,
    },
  });
}

export async function createMenuItem(
  prisma: PrismaClient,
  data: Partial<Prisma.MenuItemUncheckedCreateInput> = {},
) {
  return prisma.menuItem.create({
    data: {
      menuCategoryId: data.menuCategoryId ?? (await createMenuCategory(prisma)).id,
      name: 'Lanche de Teste',
      priceCents: 1000,
      ...data,
    },
  });
}

/** Põe um item no carrinho do cliente. O carrinho nasce junto com o primeiro item. */
export async function addToCart(
  prisma: PrismaClient,
  customerId: string,
  menuItemId: string,
  data: { quantity?: number; note?: string } = {},
) {
  const { menuCategory } = await prisma.menuItem.findUniqueOrThrow({
    where: { id: menuItemId },
    include: { menuCategory: true },
  });
  const cart = await prisma.cart.upsert({
    where: { customerId },
    create: { customerId, storeId: menuCategory.storeId },
    update: {},
  });
  return prisma.cartItem.create({ data: { cartId: cart.id, menuItemId, quantity: 1, ...data } });
}

type OrderData = Partial<Prisma.OrderUncheckedCreateInput>;

/** Um pedido de R$ 20,00 (R$ 15,00 em itens e R$ 5,00 de entrega), sem linhas de itens. */
export async function createOrder(
  prisma: PrismaClient,
  data: Partial<Prisma.OrderUncheckedCreateInput> = {},
) {
  return prisma.order.create({
    data: {
      code: unique().toUpperCase(),
      customerId: data.customerId ?? (await createUser(prisma)).id,
      storeId: data.storeId ?? (await createStore(prisma)).id,
      addressSnapshot: { district: 'Centro', street: 'Rua de Teste', number: '10', x: 6, y: 6 },
      subtotalCents: 1500,
      deliveryFeeCents: 500,
      totalCents: 2000,
      etaMinutes: 30,
      ...data,
    },
  });
}

/** Uma tentativa de pagamento aprovada. O teste troca o que precisar. */
export async function createPayment(
  prisma: PrismaClient,
  data: Partial<Prisma.PaymentUncheckedCreateInput> = {},
) {
  return prisma.payment.create({
    data: {
      orderId: data.orderId ?? (await createOrder(prisma)).id,
      status: 'APROVADO',
      scenario: 'APROVAR',
      idempotencyKey: randomUUID(),
      ...data,
    },
  });
}

/** Um entregador, já disponível para aceitar entregas. */
export async function createCourier(
  prisma: PrismaClient,
  data: Partial<Prisma.UserUncheckedCreateInput> = {},
) {
  const courier = await createUser(prisma, { role: 'COURIER', ...data });
  await prisma.courierStatus.create({ data: { courierId: courier.id, isAvailable: true } });
  return courier;
}

/** Um pedido pronto na loja, esperando um entregador. */
export async function createReadyOrder(
  prisma: PrismaClient,
  data: Partial<Prisma.OrderUncheckedCreateInput> = {},
) {
  const order = await createOrder(prisma, { status: 'PRONTO', ...data });
  await prisma.delivery.create({ data: { orderId: order.id } });
  return order;
}

/** Um pedido entregue, com o evento que diz quando. É o que o cliente pode avaliar. */
export async function createDeliveredOrder(
  prisma: PrismaClient,
  { deliveredAt = new Date(), ...data }: OrderData & { deliveredAt?: Date } = {},
) {
  return createOrder(prisma, {
    status: 'ENTREGUE',
    statusEvents: { create: { from: 'A_CAMINHO', to: 'ENTREGUE', at: deliveredAt } },
    ...data,
  });
}

/** Uma avaliação com nota 5 nas duas. Não muda a média da loja: quem faz isso é a API. */
export async function createReview(
  prisma: PrismaClient,
  data: Partial<Prisma.ReviewUncheckedCreateInput> = {},
) {
  return prisma.review.create({
    data: {
      orderId: data.orderId ?? (await createDeliveredOrder(prisma)).id,
      storeRating: 5,
      deliveryRating: 5,
      ...data,
    },
  });
}
