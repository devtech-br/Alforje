import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createTestApp, tokenFor } from '../../test/app.ts';
import { clearDatabase, holdingRow, openTestDatabase } from '../../test/database.ts';
import { createOrder, createPayment, createStore, createUser } from '../../test/factories/index.ts';
import type { Prisma, Store } from '../generated/prisma/client.ts';
import type { OrderStatus } from '../generated/prisma/enums.ts';

const { prisma, close } = openTestDatabase();
const app = createTestApp({ prisma });

let loja: Store;
let token: string;

beforeEach(async () => {
  await clearDatabase(prisma);
  loja = await createStore(prisma, { ratingAvg: 4.5, ratingCount: 2 });
  token = await tokenFor({ id: loja.ownerId, role: 'STORE_OWNER' });
});
afterEach(() => vi.useRealTimers());
afterAll(close);

type Method = 'get' | 'post';
const call = (method: Method, url = '', body?: object) =>
  request(app)[method](`/api/v1/store-orders${url}`).auth(token, { type: 'bearer' }).send(body);
const newOrder = (status: OrderStatus, data: Partial<Prisma.OrderUncheckedCreateInput> = {}) =>
  createOrder(prisma, { storeId: loja.id, status, ...data });
const secondsAgo = (seconds: number) => new Date(Date.now() - seconds * 1000);

describe('quem pode ver os pedidos da loja', () => {
  const id = randomUUID();
  it.each([
    ['get', ''],
    ['get', '/summary'],
    ['post', `/${id}/accept`],
    ['post', `/${id}/reject`],
    ['post', `/${id}/preparing`],
    ['post', `/${id}/ready`],
    ['post', `/${id}/cancel`],
  ] as [Method, string][])('%s %s: 401 sem token e 403 para cliente', async (method, url) => {
    expect((await request(app)[method](`/api/v1/store-orders${url}`)).status).toBe(401);
    token = await tokenFor(await createUser(prisma));
    expect((await call(method, url)).status).toBe(403);
  });
});

describe('GET /store-orders', () => {
  it('mostra os pedidos que esperam a loja, do mais antigo para o mais novo', async () => {
    const statuses: OrderStatus[] = [
      'CRIADO',
      'PRONTO',
      'EM_PREPARO',
      'ACEITO',
      'PAGO',
      'A_CAMINHO',
      'ENTREGUE',
      'CANCELADO',
    ];
    for (const [i, status] of statuses.entries()) {
      await newOrder(status, { createdAt: secondsAgo(100 - i) });
    }
    await createOrder(prisma, { status: 'PAGO' }); // de outra loja
    const { orders } = (await call('get')).body;
    expect(orders.map(({ status }: { status: string }) => status)).toEqual([
      'PRONTO',
      'EM_PREPARO',
      'ACEITO',
      'PAGO',
    ]);
  });

  it('mostra quem pediu e o quê, sem o endereço nem o pagamento', async () => {
    const bia = await createUser(prisma, { name: 'Bia' });
    const pedido = await newOrder('PAGO', { customerId: bia.id });
    await prisma.orderItem.create({
      data: { orderId: pedido.id, nameSnapshot: 'Pastel', unitPriceCents: 1500, quantity: 1 },
    });
    expect((await call('get')).body.orders).toEqual([
      {
        id: pedido.id,
        code: pedido.code,
        status: 'PAGO',
        customerName: 'Bia',
        items: [{ name: 'Pastel', unitPriceCents: 1500, quantity: 1, note: null }],
        subtotalCents: 1500,
        deliveryFeeCents: 500,
        totalCents: 2000,
        cancelReason: null,
        createdAt: pedido.createdAt.toISOString(),
        deliveryStatus: null,
      },
    ]);
  });

  it('mostra o pedido com pagamento "demorar" só depois dos 10 segundos', async () => {
    const { id } = await newOrder('CRIADO');
    const pagamento = await createPayment(prisma, {
      orderId: id,
      scenario: 'DEMORAR',
      status: 'PENDENTE',
    });
    expect((await call('get')).body.orders).toEqual([]);
    await prisma.payment.update({
      where: { id: pagamento.id },
      data: { createdAt: secondsAgo(10) },
    });
    // Ninguém consultou o pagamento, e mesmo assim a loja já vê o pedido pago.
    expect((await call('get')).body.orders).toMatchObject([{ id, status: 'PAGO' }]);
  });
});

describe('mudar o pedido', () => {
  it('leva o pedido de novo até pronto, e aí a entrega nasce', async () => {
    const { id } = await newOrder('PAGO');
    expect((await call('post', `/${id}/accept`)).body.order.status).toBe('ACEITO');
    expect((await call('post', `/${id}/preparing`)).body.order.status).toBe('EM_PREPARO');
    expect(await prisma.delivery.count()).toBe(0);
    expect((await call('post', `/${id}/ready`)).body.order).toMatchObject({
      status: 'PRONTO',
      deliveryStatus: 'AGUARDANDO_ENTREGADOR',
    });
    const eventos = await prisma.orderStatusEvent.findMany({
      orderBy: [{ at: 'asc' }, { to: 'asc' }],
    });
    expect(eventos.map(({ from, to, actorId }) => [from, to, actorId])).toEqual([
      ['PAGO', 'ACEITO', loja.ownerId],
      ['ACEITO', 'EM_PREPARO', loja.ownerId],
      ['EM_PREPARO', 'PRONTO', loja.ownerId],
    ]);
  });

  it('aceita um pedido que o tempo pagou, e grava as duas mudanças', async () => {
    const { id } = await newOrder('CRIADO', { createdAt: secondsAgo(60) });
    await createPayment(prisma, {
      orderId: id,
      scenario: 'DEMORAR',
      status: 'PENDENTE',
      createdAt: secondsAgo(30),
    });
    expect((await call('post', `/${id}/accept`)).status).toBe(200);
    expect(await prisma.payment.findFirst()).toMatchObject({ status: 'APROVADO' });
    const eventos = await prisma.orderStatusEvent.findMany({ orderBy: { at: 'asc' } });
    expect(eventos.map(({ to }) => to)).toEqual(['PAGO', 'ACEITO']);
  });

  it('recusa um pulo na ordem', async () => {
    const { id } = await newOrder('PAGO');
    for (const acao of ['preparing', 'ready']) {
      const resposta = await call('post', `/${id}/${acao}`);
      expect(resposta.status).toBe(409);
      expect(resposta.body.error.code).toBe('INVALID_STATUS_TRANSITION');
    }
  });

  it('responde 404 para o pedido de outra loja', async () => {
    const deOutra = await createOrder(prisma, { status: 'PAGO' });
    for (const id of [deOutra.id, randomUUID(), 'abc']) {
      expect((await call('post', `/${id}/accept`)).status).toBe(404);
    }
    expect(await prisma.order.findFirst()).toEqual(deOutra);
  });

  it.each([
    ['reject', 'PAGO'],
    ['cancel', 'ACEITO'],
    ['cancel', 'EM_PREPARO'],
    ['cancel', 'PRONTO'],
  ] as const)('%s em %s: pede o motivo e estorna', async (acao, status) => {
    const { id } = await newOrder(status);
    await createPayment(prisma, { orderId: id });
    if (status === 'PRONTO') await prisma.delivery.create({ data: { orderId: id } });

    expect((await call('post', `/${id}/${acao}`, { reason: ' ' })).status).toBe(422);
    const { order } = (await call('post', `/${id}/${acao}`, { reason: 'acabou o queijo' })).body;
    expect(order).toMatchObject({ status: 'CANCELADO', cancelReason: 'acabou o queijo' });
    expect(await prisma.payment.findFirst()).toMatchObject({ status: 'ESTORNADO' });
    expect(await prisma.delivery.count()).toBe(0);
  });

  it('não cancela o pedido pronto que um entregador já aceitou', async () => {
    const { id } = await newOrder('PRONTO');
    const { id: courierId } = await createUser(prisma, { role: 'COURIER' });
    await prisma.delivery.create({ data: { orderId: id, courierId, status: 'ACEITA' } });
    const resposta = await call('post', `/${id}/cancel`, { reason: 'mudei de ideia' });
    expect(resposta.status).toBe(409);
    expect(resposta.body.error.code).toBe('INVALID_STATUS_TRANSITION');
    expect(await prisma.order.findFirst()).toMatchObject({ status: 'PRONTO' });
  });

  it('deixa passar só um quando a loja aceita e o cliente cancela juntos', async () => {
    const bia = await createUser(prisma);
    const tokenDaBia = await tokenFor(bia);
    const { id } = await newOrder('PAGO', { customerId: bia.id });
    const respostas = await holdingRow(prisma, 'orders', id, () => [
      call('post', `/${id}/accept`).then((resposta) => resposta),
      request(app)
        .post(`/api/v1/orders/${id}/cancel`)
        .auth(tokenDaBia, { type: 'bearer' })
        .then((resposta) => resposta),
    ]);
    expect(respostas.map(({ status }) => status).sort()).toEqual([200, 409]);
    expect(await prisma.orderStatusEvent.count()).toBe(1);
  });
});

describe('GET /store-orders/summary', () => {
  it('soma os itens dos pedidos pagos de hoje, no dia de Brasília', async () => {
    // 22:30 em Brasília. No UTC, já é o dia seguinte.
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2027-01-15T22:30:00-03:00') });
    token = await tokenFor({ id: loja.ownerId, role: 'STORE_OWNER' }); // o outro já venceu
    const as = (hora: string) => ({ createdAt: new Date(`2027-01-15T${hora}:00-03:00`) });
    await newOrder('ENTREGUE', as('00:00'));
    await newOrder('PAGO', { ...as('22:00'), subtotalCents: 1000, totalCents: 1500 });
    // Pago pelo tempo, sem o banco saber.
    const demorado = await newOrder('CRIADO', as('21:30'));
    await createPayment(prisma, {
      orderId: demorado.id,
      scenario: 'DEMORAR',
      status: 'PENDENTE',
      ...as('21:31'),
    });
    // Nenhum destes conta: sem pagar, vencido, cancelado, de ontem e de outra loja.
    await newOrder('CRIADO', as('22:29'));
    await newOrder('CRIADO', as('20:00'));
    await newOrder('CANCELADO', as('12:00'));
    await newOrder('ENTREGUE', { createdAt: new Date('2027-01-14T23:59:59-03:00') });
    await createOrder(prisma, { status: 'ENTREGUE', ...as('12:00') });

    expect((await call('get', '/summary')).body).toEqual({
      summary: {
        date: '2027-01-15',
        orderCount: 3,
        revenueCents: 4000,
        ratingAvg: 4.5,
        ratingCount: 2,
      },
    });
  });
});
