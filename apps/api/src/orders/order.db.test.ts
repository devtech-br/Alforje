import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { createTestApp, tokenFor } from '../../test/app.ts';
import { clearDatabase, holdingRow, openTestDatabase } from '../../test/database.ts';
import {
  addToCart,
  createAddress,
  createDeliveredOrder,
  createDistrict,
  createMenuCategory,
  createMenuItem,
  createOrder,
  createPayment,
  createReview,
  createStore,
  createUser,
  openAllWeek,
} from '../../test/factories/index.ts';
import type { Address, MenuItem, Store, User } from '../generated/prisma/client.ts';

const { prisma, close } = openTestDatabase();
const app = createTestApp({ prisma });

let ana: User;
let token: string;
let casa: Address;
let loja: Store;
let pastel: MenuItem;

beforeEach(async () => {
  await clearDatabase(prisma);
  ana = await createUser(prisma);
  token = await tokenFor(ana);
  const { id: districtId } = await createDistrict(prisma, { name: 'Centro' });
  // A 3 km da loja: R$ 8,50 de taxa e 20 + 9 minutos.
  casa = await createAddress(prisma, { userId: ana.id, districtId, x: 9, isDefault: true });
  loja = await createStore(prisma, { name: 'Pastel do Zé', slug: 'ze', minOrderCents: 1700 });
  await openAllWeek(prisma, loja.id);
  const { id: menuCategoryId } = await createMenuCategory(prisma, { storeId: loja.id });
  pastel = await createMenuItem(prisma, { menuCategoryId, name: 'Pastel', priceCents: 850 });
});
afterAll(close);

type Method = 'get' | 'post';
const call = (method: Method, url: string, body?: object) =>
  request(app)[method](`/api/v1${url}`).auth(token, { type: 'bearer' }).send(body);
const checkout = (addressId = casa.id) => call('post', '/orders', { addressId });
const cancel = (id: string) => call('post', `/orders/${id}/cancel`);
const minutesAgo = (minutes: number) => new Date(Date.now() - minutes * 60_000);

describe('quem pode usar os pedidos', () => {
  it.each([
    ['get', '/orders'],
    ['post', '/orders'],
    ['get', `/orders/${randomUUID()}`],
    ['post', `/orders/${randomUUID()}/cancel`],
  ] as [Method, string][])('%s %s: 401 sem token e 403 para lojista', async (method, url) => {
    expect((await request(app)[method](`/api/v1${url}`)).status).toBe(401);
    token = await tokenFor({ id: loja.ownerId, role: 'STORE_OWNER' });
    expect((await call(method, url)).status).toBe(403);
  });
});

describe('POST /orders', () => {
  it('transforma o carrinho em pedido, com as contas em centavos', async () => {
    await addToCart(prisma, ana.id, pastel.id, { quantity: 2, note: 'sem cebola' });
    const resposta = await checkout();
    expect(resposta.status).toBe(201);
    expect(resposta.body.order).toEqual({
      id: expect.any(String),
      code: expect.stringMatching(/^[A-HJ-NP-Z2-9]{6}$/),
      status: 'CRIADO',
      store: { name: 'Pastel do Zé', slug: 'ze' },
      items: [{ name: 'Pastel', unitPriceCents: 850, quantity: 2, note: 'sem cebola' }],
      address: { district: 'Centro', street: 'Rua de Teste', number: '10', complement: null },
      subtotalCents: 1700,
      deliveryFeeCents: 850,
      totalCents: 2550,
      etaMinutes: 29,
      cancelReason: null,
      createdAt: expect.any(String),
      history: [{ from: null, to: 'CRIADO', at: resposta.body.order.createdAt }],
      payments: [],
      delivery: null,
      review: null,
      expectedAt: null,
    });
    expect(await prisma.cart.count()).toBe(0);
    expect(await prisma.orderStatusEvent.findFirst()).toMatchObject({ actorId: ana.id });
  });

  it('congela o nome, o preço e o endereço', async () => {
    await addToCart(prisma, ana.id, pastel.id, { quantity: 2 });
    const { id } = (await checkout()).body.order;
    await prisma.menuItem.update({
      where: { id: pastel.id },
      data: { name: 'Outro', priceCents: 9999 },
    });
    await prisma.address.delete({ where: { id: casa.id } });
    expect((await call('get', `/orders/${id}`)).body.order).toMatchObject({
      items: [{ name: 'Pastel', unitPriceCents: 850 }],
      address: { street: 'Rua de Teste' },
      totalCents: 2550,
    });
  });

  it('ignora preço e itens que vierem no corpo', async () => {
    await addToCart(prisma, ana.id, pastel.id, { quantity: 2 });
    const { body } = await call('post', '/orders', {
      addressId: casa.id,
      totalCents: 1,
      items: [],
    });
    expect(body.order.totalCents).toBe(2550);
  });

  const recusa = async (code: string, addressId?: string) => {
    const resposta = await checkout(addressId);
    expect(resposta.status).toBe(409);
    expect(resposta.body.error.code).toBe(code);
    expect(await prisma.order.count()).toBe(0);
  };

  it('recusa o carrinho vazio', () => recusa('CART_EMPTY'));

  it('recusa o carrinho em que o lojista apagou o único item', async () => {
    await prisma.store.update({ where: { id: loja.id }, data: { minOrderCents: 0 } });
    await addToCart(prisma, ana.id, pastel.id);
    await prisma.menuItem.delete({ where: { id: pastel.id } });
    await recusa('CART_EMPTY');
  });

  it('recusa um centavo abaixo do mínimo e aceita o valor exato', async () => {
    await addToCart(prisma, ana.id, pastel.id, { quantity: 2 });
    await prisma.store.update({ where: { id: loja.id }, data: { minOrderCents: 1701 } });
    await recusa('BELOW_MIN_ORDER');
    await prisma.store.update({ where: { id: loja.id }, data: { minOrderCents: 1700 } });
    expect((await checkout()).status).toBe(201);
  });

  it('recusa com a loja fechada', async () => {
    await addToCart(prisma, ana.id, pastel.id, { quantity: 2 });
    await prisma.openingHour.deleteMany();
    await recusa('STORE_CLOSED');
  });

  it('aceita no limite do raio e recusa 100 metros depois', async () => {
    await addToCart(prisma, ana.id, pastel.id, { quantity: 2 });
    const fora = await createAddress(prisma, { userId: ana.id, x: 11.1 }); // 5,1 km
    await recusa('OUT_OF_DELIVERY_AREA', fora.id);
    const limite = await createAddress(prisma, { userId: ana.id, x: 11 }); // 5 km
    expect((await checkout(limite.id)).status).toBe(201);
  });

  it('para quando um item ficou indisponível, sem fechar o resto', async () => {
    await addToCart(prisma, ana.id, pastel.id, { quantity: 2 });
    const suco = await createMenuItem(prisma, {
      menuCategoryId: pastel.menuCategoryId,
      name: 'Suco',
    });
    await addToCart(prisma, ana.id, suco.id);
    await prisma.menuItem.update({ where: { id: suco.id }, data: { isAvailable: false } });
    await recusa('CART_ITEMS_UNAVAILABLE');
    // Ver o carrinho tira o item e avisa. Depois disso, dá para fechar.
    await call('get', '/cart');
    expect((await checkout()).body.order.items).toHaveLength(1);
  });

  it('não aceita o endereço de outra pessoa nem a falta dele', async () => {
    await addToCart(prisma, ana.id, pastel.id, { quantity: 2 });
    expect((await checkout((await createAddress(prisma)).id)).status).toBe(404);
    expect((await call('post', '/orders', {})).status).toBe(422);
  });

  it('cria um pedido só quando dois cliques chegam juntos', async () => {
    await addToCart(prisma, ana.id, pastel.id, { quantity: 2 });
    const respostas = await holdingRow(prisma, 'users', ana.id, () => [
      checkout().then((resposta) => resposta),
      checkout().then((resposta) => resposta),
    ]);
    expect(respostas.map(({ status }) => status).sort()).toEqual([201, 409]);
    expect(await prisma.order.count()).toBe(1);
  });
});

describe('ver os pedidos', () => {
  it('lista só os meus, do mais novo para o mais antigo, em páginas', async () => {
    await createOrder(prisma);
    for (const minutes of [3, 1, 2]) {
      await createOrder(prisma, {
        code: `HA${minutes}MIN`,
        customerId: ana.id,
        storeId: loja.id,
        createdAt: minutesAgo(minutes),
      });
    }
    const { body } = await call('get', '/orders?pageSize=2');
    expect(body.pagination).toEqual({ page: 1, pageSize: 2, total: 3, totalPages: 2 });
    expect(body.orders).toEqual([
      {
        id: expect.any(String),
        code: 'HA1MIN',
        status: 'CRIADO',
        store: { name: 'Pastel do Zé', slug: 'ze' },
        totalCents: 2000,
        createdAt: expect.any(String),
      },
      expect.objectContaining({ code: 'HA2MIN' }),
    ]);
    const segunda = await call('get', '/orders?pageSize=2&page=2');
    expect(segunda.body.orders).toMatchObject([{ code: 'HA3MIN' }]);
  });

  it('responde 404 para o pedido de outra pessoa, sem mudar nada', async () => {
    const daBia = await createOrder(prisma);
    for (const id of [daBia.id, randomUUID(), 'abc']) {
      expect((await call('get', `/orders/${id}`)).status).toBe(404);
      expect((await cancel(id)).status).toBe(404);
    }
    expect(await prisma.order.findFirst()).toEqual(daBia);
  });

  it('mostra o pedido sem pagamento como cancelado depois de 15 minutos', async () => {
    const createdAt = minutesAgo(60);
    const { id } = await createOrder(prisma, { customerId: ana.id, createdAt });
    const { order } = (await call('get', `/orders/${id}`)).body;
    expect(order).toMatchObject({
      status: 'CANCELADO',
      cancelReason: 'pagamento não concluído',
      history: [{ from: 'CRIADO', to: 'CANCELADO', at: minutesAgoFrom(createdAt, 15) }],
    });
    expect((await call('get', '/orders')).body.orders[0].status).toBe('CANCELADO');
    // Ler não grava: no banco, o pedido continua como estava.
    expect(await prisma.order.findFirst()).toMatchObject({ status: 'CRIADO', cancelReason: null });
  });

  it('traz a avaliação, para o site não pedir de novo', async () => {
    const { id } = await createDeliveredOrder(prisma, { customerId: ana.id });
    await createReview(prisma, { orderId: id, storeRating: 4, comment: 'Ótimo' });
    expect((await call('get', `/orders/${id}`)).body.order.review).toEqual({
      storeRating: 4,
      deliveryRating: 5,
      comment: 'Ótimo',
      createdAt: expect.any(String),
    });
  });

  it('mostra a previsão a partir da hora do pagamento', async () => {
    const pedido = await createOrder(prisma, { customerId: ana.id, status: 'PAGO' });
    const pagoEm = new Date('2027-01-15T12:00:00Z');
    await prisma.orderStatusEvent.create({
      data: { orderId: pedido.id, from: 'CRIADO', to: 'PAGO', at: pagoEm },
    });
    const { order } = (await call('get', `/orders/${pedido.id}`)).body;
    expect(order.expectedAt).toBe('2027-01-15T12:30:00.000Z');
  });
});

/** Tantos minutos depois de uma data, no formato em que a API responde. */
const minutesAgoFrom = (date: Date, minutes: number) =>
  new Date(date.getTime() + minutes * 60_000).toISOString();

describe('POST /orders/:id/cancel', () => {
  it('cancela antes de pagar', async () => {
    const { id } = await createOrder(prisma, { customerId: ana.id });
    const resposta = await cancel(id);
    expect(resposta.status).toBe(200);
    expect(resposta.body.order).toMatchObject({
      status: 'CANCELADO',
      cancelReason: 'cancelado pelo cliente',
      history: [{ from: 'CRIADO', to: 'CANCELADO' }],
    });
    expect(await prisma.orderStatusEvent.findFirst()).toMatchObject({ actorId: ana.id });
  });

  it('estorna o pagamento aprovado, e só ele', async () => {
    const { id } = await createOrder(prisma, { customerId: ana.id, status: 'PAGO' });
    await createPayment(prisma, {
      orderId: id,
      scenario: 'RECUSAR',
      status: 'RECUSADO',
      createdAt: minutesAgo(2),
    });
    await createPayment(prisma, { orderId: id });
    const { order } = (await cancel(id)).body;
    expect(order.payments).toMatchObject([{ status: 'RECUSADO' }, { status: 'ESTORNADO' }]);
    expect(order.expectedAt).toBeNull();
  });

  it('não cancela depois que a loja aceitou', async () => {
    const { id } = await createOrder(prisma, { customerId: ana.id, status: 'ACEITO' });
    const resposta = await cancel(id);
    expect(resposta.status).toBe(409);
    expect(resposta.body.error.code).toBe('INVALID_STATUS_TRANSITION');
  });

  it('espera o pagamento em andamento terminar', async () => {
    const { id } = await createOrder(prisma, { customerId: ana.id });
    await createPayment(prisma, { orderId: id, scenario: 'DEMORAR', status: 'PENDENTE' });
    const resposta = await cancel(id);
    expect(resposta.status).toBe(409);
    expect(resposta.body.error.code).toBe('PAYMENT_IN_PROGRESS');
  });

  it('grava o pagamento que o tempo aprovou antes de cancelar e estornar', async () => {
    const createdAt = minutesAgo(2);
    const { id } = await createOrder(prisma, { customerId: ana.id, createdAt });
    await createPayment(prisma, {
      orderId: id,
      scenario: 'DEMORAR',
      status: 'PENDENTE',
      createdAt,
    });
    const { order } = (await cancel(id)).body;
    expect(order.history).toMatchObject([
      { from: 'CRIADO', to: 'PAGO', at: new Date(createdAt.getTime() + 10_000).toISOString() },
      { from: 'PAGO', to: 'CANCELADO' },
    ]);
    expect(order.payments).toMatchObject([{ status: 'ESTORNADO' }]);
    expect(order.payments[0].settledAt).toBe(order.history[0].at);
    const [pago] = await prisma.orderStatusEvent.findMany({ orderBy: { at: 'asc' } });
    expect(pago).toMatchObject({ actorId: null });
  });

  it('não cancela de novo um pedido que já venceu', async () => {
    const { id } = await createOrder(prisma, { customerId: ana.id, createdAt: minutesAgo(15) });
    expect((await cancel(id)).status).toBe(409);
  });
});
