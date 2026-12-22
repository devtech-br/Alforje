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
