import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { createTestApp, tokenFor } from '../../test/app.ts';
import { clearDatabase, holdingRow, openTestDatabase } from '../../test/database.ts';
import {
  createCourier,
  createDistrict,
  createOrder,
  createReadyOrder,
  createStore,
  createUser,
} from '../../test/factories/index.ts';
import type { Order, User } from '../generated/prisma/client.ts';

const { prisma, close } = openTestDatabase();
const app = createTestApp({ prisma });

let leo: User;
let token: string;
let pedido: Order;

beforeEach(async () => {
  await clearDatabase(prisma);
  leo = await createCourier(prisma);
  token = await tokenFor(leo);
  const { id: districtId } = await createDistrict(prisma, { name: 'Porto' });
  const { id: storeId } = await createStore(prisma, { name: 'Pastel do Zé', districtId });
  const { id: customerId } = await createUser(prisma, { name: 'Ana' });
  pedido = await createReadyOrder(prisma, { storeId, customerId });
});
afterAll(close);

type Method = 'get' | 'post' | 'put';
const call = (method: Method, url: string, body?: object, as = token) =>
  request(app)[method](`/api/v1/courier${url}`).auth(as, { type: 'bearer' }).send(body);
const act = (action: string, id = pedido.id, as = token) =>
  call('post', `/deliveries/${id}/${action}`, undefined, as);
const board = async () => (await call('get', '/available-orders')).body;
const setAvailable = (isAvailable: unknown) => call('put', '/availability', { isAvailable });

const LOJA = { name: 'Pastel do Zé', street: 'Rua da Loja', number: '1', district: 'Porto' };

describe('quem pode usar a área do entregador', () => {
  const id = randomUUID();
  it.each([
    ['put', '/availability'],
    ['get', '/available-orders'],
    ['post', `/deliveries/${id}/accept`],
    ['post', `/deliveries/${id}/picked-up`],
    ['post', `/deliveries/${id}/advance`],
    ['post', `/deliveries/${id}/delivered`],
  ] as [Method, string][])('%s %s: 401 sem token e 403 para cliente', async (method, url) => {
    expect((await request(app)[method](`/api/v1/courier${url}`)).status).toBe(401);
    token = await tokenFor(await createUser(prisma));
    expect((await call(method, url)).status).toBe(403);
  });
});

describe('disponibilidade', () => {
  it('liga e desliga, e quem nunca escolheu está indisponível', async () => {
    token = await tokenFor(await createUser(prisma, { role: 'COURIER' }));
    expect(await board()).toEqual({ isAvailable: false, currentDelivery: null, orders: [] });
    expect((await setAvailable(true)).body).toEqual({ isAvailable: true });
    expect((await board()).orders).toHaveLength(1);
    expect((await setAvailable(false)).body).toEqual({ isAvailable: false });
    expect(await board()).toMatchObject({ isAvailable: false, orders: [] });
  });

  it('recusa o que não é true nem false', async () => {
    for (const valor of ['true', 1, undefined])
      expect((await setAvailable(valor)).status).toBe(422);
  });

  it('não deixa um indisponível aceitar', async () => {
    await setAvailable(false);
    const resposta = await act('accept');
    expect(resposta.status).toBe(409);
    expect(resposta.body.error.code).toBe('COURIER_UNAVAILABLE');
  });

  it('deixa terminar a entrega de quem ficou indisponível no caminho', async () => {
    await act('accept');
    await setAvailable(false);
    expect((await board()).currentDelivery).toMatchObject({ orderId: pedido.id });
    expect((await act('picked-up')).status).toBe(200);
  });
});

describe('GET /courier/available-orders', () => {
  it('mostra os pedidos prontos, do mais antigo para o mais novo, só com o bairro', async () => {
    const antigo = await createReadyOrder(prisma, { createdAt: new Date(Date.now() - 60_000) });
    await createOrder(prisma, { status: 'EM_PREPARO' });
    const { orders } = await board();
    expect(orders).toEqual([
      expect.objectContaining({ orderId: antigo.id }),
      {
        orderId: pedido.id,
        code: pedido.code,
        feeCents: 500,
        store: LOJA,
        customerDistrict: 'Centro',
      },
    ]);
  });
});

describe('a entrega, do aceite ao fim', () => {
  it('leva o pedido até ENTREGUE', async () => {
    const aceite = await act('accept');
    expect(aceite.status).toBe(200);
    expect(aceite.body.delivery).toEqual({
      orderId: pedido.id,
      code: pedido.code,
      status: 'ACEITA',
      progress: 0,
      feeCents: 500,
      store: LOJA,
      customer: {
        name: 'Ana',
        address: { district: 'Centro', street: 'Rua de Teste', number: '10', complement: null },
      },
    });
    expect(await board()).toMatchObject({
      currentDelivery: { orderId: pedido.id, status: 'ACEITA' },
      orders: [],
    });
    // Aceitar ainda não é sair: para o cliente, o pedido continua pronto na loja.
    expect(await prisma.order.findFirst()).toMatchObject({ status: 'PRONTO' });

    expect((await act('picked-up')).body.delivery.status).toBe('RETIRADA');
    expect(await prisma.order.findFirst()).toMatchObject({ status: 'A_CAMINHO' });

    const caminho: number[] = [];
    for (let i = 0; i < 5; i++) caminho.push((await act('advance')).body.delivery.progress);
    expect(caminho).toEqual([25, 50, 75, 100, 100]);

    expect((await act('delivered')).body.delivery).toMatchObject({ status: 'ENTREGUE' });
    expect(await prisma.order.findFirst()).toMatchObject({ status: 'ENTREGUE' });
    expect((await board()).currentDelivery).toBeNull();

    const eventos = await prisma.orderStatusEvent.findMany({
      orderBy: [{ at: 'asc' }, { to: 'asc' }],
    });
    expect(eventos.map(({ from, to, actorId }) => [from, to, actorId])).toEqual([
      ['PRONTO', 'A_CAMINHO', leo.id],
      ['A_CAMINHO', 'ENTREGUE', leo.id],
    ]);
  });

  it('completa o trajeto de quem entregou sem avançar', async () => {
    await act('accept');
    await act('picked-up');
    expect((await act('delivered')).body.delivery.progress).toBe(100);
  });

  it('recusa um passo fora da ordem', async () => {
    const recusa = async (acao: string) => {
      const resposta = await act(acao);
      expect(resposta.status).toBe(409);
      expect(resposta.body.error.code).toBe('INVALID_STATUS_TRANSITION');
    };
    await act('accept');
    await recusa('advance');
    await recusa('delivered');
    await act('picked-up');
    await recusa('picked-up');
    await act('delivered');
    await recusa('advance');
    await recusa('delivered');
  });
});

describe('uma entrega por vez, um entregador por pedido', () => {
  it('não deixa aceitar outra até terminar a primeira', async () => {
    const outro = await createReadyOrder(prisma);
    await act('accept');
    const resposta = await act('accept', outro.id);
    expect(resposta.status).toBe(409);
    expect(resposta.body.error.code).toBe('COURIER_BUSY');
    await act('picked-up');
    expect((await act('accept', outro.id)).status).toBe(409);
    await act('delivered');
    expect((await act('accept', outro.id)).status).toBe(200);
  });

  it('entrega o pedido a um só quando dois entregadores aceitam juntos', async () => {
    const tokenDaNina = await tokenFor(await createCourier(prisma));
    const respostas = await holdingRow(prisma, 'orders', pedido.id, () => [
      act('accept').then((resposta) => resposta),
      act('accept', pedido.id, tokenDaNina).then((resposta) => resposta),
    ]);
    expect(respostas.map(({ status }) => status).sort()).toEqual([200, 409]);
    const perdeu = respostas.find(({ status }) => status === 409);
    expect(perdeu?.body.error.code).toBe('DELIVERY_ALREADY_TAKEN');
  });

  it('dá uma entrega só ao entregador que aceita dois pedidos juntos', async () => {
    const outro = await createReadyOrder(prisma);
    const respostas = await holdingRow(prisma, 'users', leo.id, () => [
      act('accept').then((resposta) => resposta),
      act('accept', outro.id).then((resposta) => resposta),
    ]);
    expect(respostas.map(({ status }) => status).sort()).toEqual([200, 409]);
    expect(await prisma.delivery.count({ where: { courierId: leo.id } })).toBe(1);
  });

  it('deixa passar só um quando a loja cancela e o entregador aceita juntos', async () => {
    const { ownerId } = await prisma.store.findUniqueOrThrow({ where: { id: pedido.storeId } });
    const tokenDaLoja = await tokenFor({ id: ownerId, role: 'STORE_OWNER' });
    const respostas = await holdingRow(prisma, 'orders', pedido.id, () => [
      act('accept').then((resposta) => resposta),
      request(app)
        .post(`/api/v1/store-orders/${pedido.id}/cancel`)
        .auth(tokenDaLoja, { type: 'bearer' })
        .send({ reason: 'acabou o gás' })
        .then((resposta) => resposta),
    ]);
    expect(respostas.filter(({ status }) => status === 200)).toHaveLength(1);
    const { status } = await prisma.order.findFirstOrThrow();
    expect(await prisma.delivery.count()).toBe(status === 'CANCELADO' ? 0 : 1);
  });

  it('responde 404 para o que não está pronto ou não existe', async () => {
    const emPreparo = await createOrder(prisma, { status: 'EM_PREPARO' });
    for (const id of [emPreparo.id, randomUUID(), 'abc']) {
      expect((await act('accept', id)).status).toBe(404);
    }
  });

  it('não deixa mexer na entrega de outro entregador', async () => {
    const tokenDaNina = await tokenFor(await createCourier(prisma));
    await act('accept');
    for (const acao of ['picked-up', 'advance', 'delivered']) {
      expect((await act(acao, pedido.id, tokenDaNina)).status).toBe(404);
    }
    expect(await prisma.delivery.findFirst()).toMatchObject({
      courierId: leo.id,
      status: 'ACEITA',
    });
  });
});
