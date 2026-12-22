import { afterAll, beforeEach, expect, it } from 'vitest';
import { clearDatabase, openTestDatabase } from '../../test/database.ts';
import { createUser } from '../../test/factories/index.ts';
import { fillDatabase, seedDatabase } from './insert.ts';

const { prisma, close } = openTestDatabase();
const agora = new Date('2027-01-31T15:00:00Z');
beforeEach(() => clearDatabase(prisma));
afterAll(close);

it('enche um banco vazio com a cidade inteira', async () => {
  expect(await seedDatabase(prisma, agora)).toBe(true);
  expect(await prisma.store.count()).toBe(20);
  expect(await prisma.menuItem.count()).toBe(300);
  expect(await prisma.order.count()).toBeGreaterThanOrEqual(240);
  expect(await prisma.review.count()).toBeGreaterThan(50);
});

it('não mexe num banco que já tem dados', async () => {
  await createUser(prisma);
  expect(await seedDatabase(prisma, agora)).toBe(false);
  expect(await prisma.user.count()).toBe(1);
  expect(await prisma.store.count()).toBe(0);
});

it('acrescenta pedidos antigos sem mudar os que já existem', async () => {
  await seedDatabase(prisma, agora);
  const antes = await prisma.order.count();
  expect(await fillDatabase(prisma, 1500, agora)).toBe('done');
  expect(await prisma.order.count()).toBe(antes + 1500);
  const antigo = await prisma.order.findFirstOrThrow({
    where: { status: 'ENTREGUE' },
    orderBy: { createdAt: 'asc' },
    include: {
      items: true,
      statusEvents: { orderBy: { at: 'asc' } },
      payments: true,
      delivery: true,
    },
  });
  expect(antigo.addressSnapshot).toHaveProperty('street');
  expect(antigo.items.length).toBeGreaterThan(0);
  expect(antigo.statusEvents[0]).toMatchObject({ from: null, to: 'CRIADO', at: antigo.createdAt });
  expect(antigo.payments.length).toBeGreaterThan(0);
  expect(antigo.delivery?.status).toBe('ENTREGUE');
  // Rodar de novo criaria os mesmos pedidos outra vez, então não faz nada.
  expect(await fillDatabase(prisma, 1500, agora)).toBe('already-filled');
  expect(await prisma.order.count()).toBe(antes + 1500);
});

it('só acrescenta pedidos se a cidade já existe', async () => {
  expect(await fillDatabase(prisma, 10, agora)).toBe('needs-seed');
});
