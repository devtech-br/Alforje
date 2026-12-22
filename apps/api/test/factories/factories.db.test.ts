import { afterAll, beforeEach, expect, it } from 'vitest';
import { clearDatabase, openTestDatabase } from '../database.ts';
import { createAddress, createMenuItem, createOrder, createStore, createUser } from './index.ts';

const { prisma, close } = openTestDatabase();
beforeEach(() => clearDatabase(prisma));
afterAll(close);

it('cria tudo de que o registro precisa', async () => {
  const item = await createMenuItem(prisma);
  const loja = await prisma.store.findFirstOrThrow({
    where: { menuCategories: { some: { items: { some: { id: item.id } } } } },
  });
  expect(loja.status).toBe('ATIVA');
});

it('usa o valor que o teste informou', async () => {
  const cliente = await createUser(prisma, { name: 'Ana' });
  const endereco = await createAddress(prisma, { userId: cliente.id, street: 'Rua A' });
  expect(endereco).toMatchObject({ userId: cliente.id, street: 'Rua A' });
  expect(await prisma.user.count()).toBe(1); // não criou outra pessoa à toa
});

it('pode ser chamada várias vezes sem repetir campo único', async () => {
  await createStore(prisma);
  await createStore(prisma);
  await createOrder(prisma);
  await createOrder(prisma);
  expect(await prisma.order.count()).toBe(2);
});
