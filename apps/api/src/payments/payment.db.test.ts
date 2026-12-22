import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { createTestApp, tokenFor } from '../../test/app.ts';
import { clearDatabase, holdingRow, openTestDatabase } from '../../test/database.ts';
import { createOrder, createPayment, createUser } from '../../test/factories/index.ts';
import type { Order, User } from '../generated/prisma/client.ts';

const { prisma, close } = openTestDatabase();
const app = createTestApp({ prisma });

let ana: User;
let token: string;
let pedido: Order;

beforeEach(async () => {
  await clearDatabase(prisma);
  ana = await createUser(prisma);
  token = await tokenFor(ana);
  pedido = await createOrder(prisma, { customerId: ana.id });
});
afterAll(close);

type Options = { key?: string; orderId?: string };
const pay = (scenario: unknown, { key = randomUUID(), orderId = pedido.id }: Options = {}) =>
  request(app)
    .post(`/api/v1/orders/${orderId}/payments`)
    .auth(token, { type: 'bearer' })
    .set('Idempotency-Key', key)
    .send({ scenario });
const orderNow = async () =>
  (await request(app).get(`/api/v1/orders/${pedido.id}`).auth(token, { type: 'bearer' })).body
    .order;
const secondsAgo = (seconds: number) => new Date(Date.now() - seconds * 1000);

it('exige login de cliente', async () => {
  const url = `/api/v1/orders/${pedido.id}/payments`;
  expect((await request(app).post(url)).status).toBe(401);
  token = await tokenFor(await createUser(prisma, { role: 'COURIER' }));
  expect((await pay('APROVAR')).status).toBe(403);
});

describe('os quatro cenários', () => {
  it('APROVAR paga o pedido na hora', async () => {
    const resposta = await pay('APROVAR');
    expect(resposta.status).toBe(201);
    const { payment } = resposta.body;
    expect(payment).toEqual({
      id: expect.any(String),
      status: 'APROVADO',
      scenario: 'APROVAR',
      createdAt: expect.any(String),
      settledAt: payment.createdAt,
    });
    expect(await orderNow()).toMatchObject({
      status: 'PAGO',
      history: [{ from: 'CRIADO', to: 'PAGO', at: payment.settledAt }],
    });
    expect(await prisma.orderStatusEvent.findFirst()).toMatchObject({ actorId: null });
  });

  it.each([
    ['RECUSAR', 'RECUSADO'],
    ['ERRO', 'ERRO'],
  ])('%s não paga, e deixa tentar de novo', async (scenario, status) => {
    const resposta = await pay(scenario);
    expect(resposta.status).toBe(201);
    expect(resposta.body.payment.status).toBe(status);
    expect((await orderNow()).status).toBe('CRIADO');
    expect((await pay('APROVAR')).status).toBe(201);
    expect(await orderNow()).toMatchObject({
      status: 'PAGO',
      payments: [{ status }, { status: 'APROVADO' }],
    });
  });

  it('DEMORAR fica pendente e é aprovado 10 segundos depois', async () => {
    const { payment } = (await pay('DEMORAR')).body;
    expect(payment).toMatchObject({ status: 'PENDENTE', settledAt: null });
    expect((await orderNow()).status).toBe('CRIADO');
    const createdAt = secondsAgo(10);
    await prisma.payment.updateMany({ data: { createdAt } });
    expect(await orderNow()).toMatchObject({
      status: 'PAGO',
      payments: [{ status: 'APROVADO', settledAt: new Date(+createdAt + 10_000).toISOString() }],
    });
  });
});

describe('uma tentativa por vez', () => {
  it.each(['DEMORAR', 'APROVAR'])('recusa outra tentativa depois de %s', async (scenario) => {
    await pay(scenario);
    const resposta = await pay('APROVAR');
    expect(resposta.status).toBe(409);
    expect(resposta.body.error.code).toBe('PAYMENT_IN_PROGRESS');
    expect(await prisma.payment.count()).toBe(1);
  });

  it.each(['APROVAR', 'RECUSAR', 'DEMORAR', 'ERRO'])(
    'não aceita %s num pedido que venceu',
    async (scenario) => {
      await prisma.order.updateMany({ data: { createdAt: secondsAgo(15 * 60) } });
      const resposta = await pay(scenario);
      expect(resposta.status).toBe(409);
      expect(resposta.body.error.code).toBe('INVALID_STATUS_TRANSITION');
      expect(await prisma.payment.count()).toBe(0);
    },
  );

  it('não paga de novo um pedido cancelado e estornado', async () => {
    await prisma.order.updateMany({ data: { status: 'CANCELADO' } });
    await createPayment(prisma, { orderId: pedido.id, status: 'ESTORNADO' });
    expect((await pay('APROVAR')).body.error.code).toBe('INVALID_STATUS_TRANSITION');
  });

  it('cobra uma vez só quando duas chaves diferentes chegam juntas', async () => {
    const respostas = await holdingRow(prisma, 'orders', pedido.id, () => [
      pay('APROVAR').then((resposta) => resposta),
      pay('APROVAR').then((resposta) => resposta),
    ]);
    expect(respostas.map(({ status }) => status).sort()).toEqual([201, 409]);
    expect(await prisma.payment.count()).toBe(1);
  });
});

describe('a chave de idempotência', () => {
  const key = 'chave-do-clique-1';

  it('devolve a mesma tentativa, sem cobrar de novo', async () => {
    const primeira = await pay('APROVAR', { key });
    const segunda = await pay('APROVAR', { key });
    expect(segunda.status).toBe(200);
    expect(segunda.body).toEqual(primeira.body);
    expect(await prisma.payment.count()).toBe(1);
    expect(await prisma.orderStatusEvent.count()).toBe(1);
  });

  it('vale também para dois cliques que chegam juntos', async () => {
    const [a, b] = await holdingRow(prisma, 'orders', pedido.id, () => [
      pay('APROVAR', { key }).then((resposta) => resposta),
      pay('APROVAR', { key }).then((resposta) => resposta),
    ]);
    expect([a!.status, b!.status].sort()).toEqual([200, 201]);
    expect(a!.body).toEqual(b!.body);
  });

  it('mostra o estado de agora ao repetir a chave de um "demorar"', async () => {
    await pay('DEMORAR', { key });
    await prisma.payment.updateMany({ data: { createdAt: secondsAgo(11) } });
    expect((await pay('DEMORAR', { key })).body.payment.status).toBe('APROVADO');
  });

  it('não serve para outro cenário nem para outro pedido', async () => {
    await pay('RECUSAR', { key });
    const outro = await createOrder(prisma, { customerId: ana.id });
    for (const resposta of [
      await pay('APROVAR', { key }),
      await pay('RECUSAR', { key, orderId: outro.id }),
    ]) {
      expect(resposta.status).toBe(409);
      expect(resposta.body.error.code).toBe('IDEMPOTENCY_KEY_REUSED');
    }
  });

  it('é recusada quando chega em dois pedidos ao mesmo tempo', async () => {
    const outro = await createOrder(prisma, { customerId: ana.id });
    const respostas = await Promise.all([
      pay('APROVAR', { key }),
      pay('APROVAR', { key, orderId: outro.id }),
    ]);
    expect(respostas.map(({ status }) => status).sort()).toEqual([201, 409]);
  });

  it.each(['', 'curta', 'com espaço no meio', 'a'.repeat(101)])('recusa "%s"', async (ruim) => {
    const resposta = await pay('APROVAR', { key: ruim });
    expect(resposta.status).toBe(422);
    expect(resposta.body.error.details[0].field).toBe('Idempotency-Key');
  });
});

it('recusa um cenário que não existe', async () => {
  for (const scenario of ['PIX', '', undefined]) expect((await pay(scenario)).status).toBe(422);
});

it('responde 404 para o pedido de outra pessoa', async () => {
  const daBia = await createOrder(prisma);
  for (const orderId of [daBia.id, randomUUID(), 'abc']) {
    expect((await pay('APROVAR', { orderId })).status).toBe(404);
  }
  expect(await prisma.payment.count()).toBe(0);
});
