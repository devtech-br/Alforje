import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createTestApp, tokenFor } from '../../test/app.ts';
import { clearDatabase, holdingRow, openTestDatabase } from '../../test/database.ts';
import {
  addToCart,
  createAddress,
  createMenuCategory,
  createMenuItem,
  createStore,
  createUser,
  openAllWeek,
} from '../../test/factories/index.ts';
import type { MenuItem, Store, User } from '../generated/prisma/client.ts';

const { prisma, close } = openTestDatabase();
const app = createTestApp({ prisma });

let ana: User;
let token: string;
let loja: Store;
let categoria: string;
let pastel: MenuItem;

beforeEach(async () => {
  await clearDatabase(prisma);
  ana = await createUser(prisma);
  token = await tokenFor(ana);
  loja = await createStore(prisma, { name: 'Pastel do Zé', minOrderCents: 1500 });
  categoria = (await createMenuCategory(prisma, { storeId: loja.id })).id;
  pastel = await newItem('Pastel', 850);
});
afterAll(close);

type Method = 'get' | 'put' | 'delete';
const call = (method: Method, url: string, body?: object) =>
  request(app)[method](`/api/v1${url}`).auth(token, { type: 'bearer' }).send(body);
const put = (id: string, body: object = { quantity: 1 }) => call('put', `/cart/items/${id}`, body);
const newItem = (name: string, priceCents = 1000) =>
  createMenuItem(prisma, { menuCategoryId: categoria, name, priceCents });
const turnOff = (id: string) =>
  prisma.menuItem.update({ where: { id }, data: { isAvailable: false } });

const VAZIO = {
  store: null,
  items: [],
  removedItems: [],
  subtotalCents: 0,
  delivery: null,
  totalCents: 0,
};

describe('quem pode usar o carrinho', () => {
  it.each([
    ['get', '/cart'],
    ['put', `/cart/items/${randomUUID()}`],
    ['delete', `/cart/items/${randomUUID()}`],
    ['delete', '/cart'],
  ] as [Method, string][])('%s %s: 401 sem token e 403 para lojista', async (method, url) => {
    expect((await request(app)[method](`/api/v1${url}`)).status).toBe(401);
    token = await tokenFor({ id: loja.ownerId, role: 'STORE_OWNER' });
    expect((await call(method, url)).status).toBe(403);
  });

  it('cada cliente vê só o seu', async () => {
    await addToCart(prisma, (await createUser(prisma)).id, pastel.id);
    expect((await call('get', '/cart')).body).toEqual({ cart: VAZIO });
  });
});

describe('PUT /cart/items/:menuItemId', () => {
  it('põe o item e devolve o carrinho com as contas em centavos', async () => {
    const resposta = await put(pastel.id, { quantity: 3, note: ' sem cebola ' });
    expect(resposta.status).toBe(200);
    expect(resposta.body.cart).toEqual({
      store: {
        id: loja.id,
        name: 'Pastel do Zé',
        slug: loja.slug,
        minOrderCents: 1500,
        isOpen: false,
      },
      items: [
        {
          menuItemId: pastel.id,
          name: 'Pastel',
          photoUrl: null,
          unitPriceCents: 850,
          quantity: 3,
          note: 'sem cebola',
          totalCents: 2550,
        },
      ],
      removedItems: [],
      subtotalCents: 2550,
      delivery: null,
      totalCents: null,
    });
  });

  it('troca a quantidade e a observação de um item que já está lá, sem somar', async () => {
    await put(pastel.id, { quantity: 3, note: 'sem cebola' });
    const { body } = await put(pastel.id, { quantity: 2 });
    expect(body.cart.items).toHaveLength(1);
    expect(body.cart.items[0]).toMatchObject({ quantity: 2, note: null });
  });

  it.each([1, 20])('aceita a quantidade %i', async (quantity) => {
    expect((await put(pastel.id, { quantity })).status).toBe(200);
  });

  it.each([0, 21, -1, 1.5, '2', undefined])('recusa a quantidade %s', async (quantity) => {
    const resposta = await put(pastel.id, { quantity });
    expect(resposta.status).toBe(422);
    expect(resposta.body.error.details[0].field).toBe('quantity');
  });

  it('aceita a observação com 140 caracteres e recusa com 141', async () => {
    expect((await put(pastel.id, { quantity: 1, note: 'a'.repeat(140) })).status).toBe(200);
    expect((await put(pastel.id, { quantity: 1, note: 'a'.repeat(141) })).status).toBe(422);
  });

  it('recusa um item de outra loja e deixa o carrinho como estava', async () => {
    await put(pastel.id);
    const deOutra = await createMenuItem(prisma);
    const resposta = await put(deOutra.id);
    expect(resposta.status).toBe(409);
    expect(resposta.body.error.code).toBe('CART_FROM_ANOTHER_STORE');
    expect((await call('get', '/cart')).body.cart.items).toMatchObject([{ name: 'Pastel' }]);

    // Quem confirma a troca esvazia o carrinho e tenta de novo.
    expect((await call('delete', '/cart')).status).toBe(204);
    expect((await put(deOutra.id)).status).toBe(200);
  });

  it('não prende a pessoa a uma loja em que tudo ficou indisponível', async () => {
    await put(pastel.id);
    await turnOff(pastel.id);
    const deOutra = await createMenuItem(prisma);
    const { status, body } = await put(deOutra.id);
    expect(status).toBe(200);
    expect(body.cart.items).toMatchObject([{ menuItemId: deOutra.id }]);
    expect(body.cart.removedItems).toEqual([{ menuItemId: pastel.id, name: 'Pastel' }]);
  });

  it('recusa um item indisponível', async () => {
    await turnOff(pastel.id);
    const resposta = await put(pastel.id);
    expect(resposta.status).toBe(409);
    expect(resposta.body.error.code).toBe('MENU_ITEM_UNAVAILABLE');
  });

  it('responde 404 para item que não existe ou de loja fora do ar', async () => {
    await prisma.store.update({ where: { id: loja.id }, data: { status: 'BLOQUEADA' } });
    for (const id of [pastel.id, randomUUID(), 'abc']) expect((await put(id)).status).toBe(404);
  });

  it('para em 50 itens diferentes, mas ainda deixa mudar os que estão lá', async () => {
    const itens = await Promise.all(Array.from({ length: 50 }, (_, i) => newItem(`Item ${i}`)));
    const { cartId } = await addToCart(prisma, ana.id, itens[0]!.id);
    await prisma.cartItem.createMany({
      data: itens.slice(1).map(({ id }) => ({ cartId, menuItemId: id, quantity: 1 })),
    });
    const resposta = await put(pastel.id);
    expect(resposta.status).toBe(409);
    expect(resposta.body.error.code).toBe('CART_FULL');
    expect((await put(itens[0]!.id, { quantity: 5 })).status).toBe(200);
  });

  it('fica com uma loja só quando dois itens de lojas diferentes chegam juntos', async () => {
    const deOutra = await createMenuItem(prisma);
    const respostas = await holdingRow(prisma, 'users', ana.id, () => [
      put(pastel.id).then((resposta) => resposta),
      put(deOutra.id).then((resposta) => resposta),
    ]);
    expect(respostas.map(({ status }) => status).sort()).toEqual([200, 409]);
    expect(await prisma.cartItem.count()).toBe(1);
  });
});

describe('GET /cart', () => {
  it('mostra os itens em ordem alfabética, com a taxa e o total do endereço padrão', async () => {
    // 3 km de distância: R$ 4,00 + 30 x R$ 0,15 = R$ 8,50. Preparo de 20 min + 9 min.
    const casa = await createAddress(prisma, { userId: ana.id, x: 9, isDefault: true });
    const agua = await newItem('Água', 300);
    await addToCart(prisma, ana.id, pastel.id, { quantity: 2 });
    await addToCart(prisma, ana.id, agua.id);
    await openAllWeek(prisma, loja.id);

    const { cart } = (await call('get', '/cart')).body;
    expect(cart.items.map(({ name }: { name: string }) => name)).toEqual(['Água', 'Pastel']);
    expect(cart).toMatchObject({
      store: { isOpen: true },
      subtotalCents: 2000,
      delivery: { addressId: casa.id, isInsideRadius: true, feeCents: 850, etaMinutes: 29 },
      totalCents: 2850,
    });
  });

  it('usa o endereço escolhido e avisa quando a loja não entrega nele', async () => {
    await createAddress(prisma, { userId: ana.id, isDefault: true });
    const longe = await createAddress(prisma, { userId: ana.id, x: 0 });
    await addToCart(prisma, ana.id, pastel.id);
    const { cart } = (await call('get', `/cart?addressId=${longe.id}`)).body;
    expect(cart).toMatchObject({
      delivery: { addressId: longe.id, isInsideRadius: false, feeCents: null, etaMinutes: null },
      totalCents: null,
    });
  });

  it('não aceita o endereço de outra pessoa', async () => {
    const daBia = await createAddress(prisma);
    expect((await call('get', `/cart?addressId=${daBia.id}`)).status).toBe(404);
    expect((await call('get', '/cart?addressId=abc')).status).toBe(422);
  });

  it('usa o preço de agora, e não o de quando o item entrou', async () => {
    await put(pastel.id);
    await prisma.menuItem.update({ where: { id: pastel.id }, data: { priceCents: 900 } });
    expect((await call('get', '/cart')).body.cart.subtotalCents).toBe(900);
  });

  it('tira o item que ficou indisponível e avisa uma vez', async () => {
    const suco = await newItem('Suco');
    await addToCart(prisma, ana.id, pastel.id);
    await addToCart(prisma, ana.id, suco.id);
    await turnOff(suco.id);

    const { cart } = (await call('get', '/cart')).body;
    expect(cart.removedItems).toEqual([{ menuItemId: suco.id, name: 'Suco' }]);
    expect(cart.items).toMatchObject([{ name: 'Pastel' }]);
    expect((await call('get', '/cart')).body.cart.removedItems).toEqual([]);
  });

  it('esvazia o carrinho quando a loja sai do ar', async () => {
    await addToCart(prisma, ana.id, pastel.id);
    await prisma.store.update({ where: { id: loja.id }, data: { status: 'BLOQUEADA' } });
    expect((await call('get', '/cart')).body.cart).toEqual({
      ...VAZIO,
      removedItems: [{ menuItemId: pastel.id, name: 'Pastel' }],
    });
    expect(await prisma.cart.count()).toBe(0);
  });
});

describe('quando o lojista apaga o item do cardápio', () => {
  it('o carrinho que só tinha ele fica vazio e não prende a pessoa à loja', async () => {
    await addToCart(prisma, ana.id, pastel.id);
    await prisma.menuItem.delete({ where: { id: pastel.id } });
    expect((await call('get', '/cart')).body.cart).toEqual(VAZIO);
  });

  it('dá para pôr um item de outra loja logo depois', async () => {
    await addToCart(prisma, ana.id, pastel.id);
    await prisma.menuItem.delete({ where: { id: pastel.id } });
    expect((await put((await createMenuItem(prisma)).id)).status).toBe(200);
  });

  it('responde 404 se ele for apagado no mesmo instante', async () => {
    let resposta: Promise<{ status: number }> | undefined;
    await prisma.$transaction(async (tx) => {
      await tx.menuItem.delete({ where: { id: pastel.id } });
      // Até a transação terminar, o cliente ainda vê o item. Ele fica esperando na gravação.
      resposta = put(pastel.id).then((recebida) => recebida);
      await vi.waitFor(async () => {
        const [fila] = await prisma.$queryRaw<{ total: number }[]>`
          SELECT count(*)::int AS total FROM pg_stat_activity
          WHERE datname = current_database() AND wait_event_type = 'Lock'`;
        expect(fila?.total).toBe(1);
      }, 4_000);
    });
    expect((await resposta)?.status).toBe(404);
  });
});

describe('tirar do carrinho', () => {
  it('tira um item só, do carrinho de quem pediu', async () => {
    const suco = await newItem('Suco');
    const bia = await createUser(prisma);
    await addToCart(prisma, bia.id, suco.id);
    await addToCart(prisma, ana.id, suco.id);
    await addToCart(prisma, ana.id, pastel.id);
    const { status, body } = await call('delete', `/cart/items/${suco.id}`);
    expect(status).toBe(200);
    expect(body.cart.items).toMatchObject([{ name: 'Pastel' }]);
    expect(await prisma.cartItem.count({ where: { cart: { customerId: bia.id } } })).toBe(1);
  });

  it('solta a loja quando sai o último item', async () => {
    await addToCart(prisma, ana.id, pastel.id);
    expect((await call('delete', `/cart/items/${pastel.id}`)).body).toEqual({ cart: VAZIO });
    expect(await prisma.cart.count()).toBe(0);
  });

  it('não reclama do que já não está lá', async () => {
    for (const id of [randomUUID(), 'abc']) {
      expect((await call('delete', `/cart/items/${id}`)).status).toBe(200);
    }
    expect((await call('delete', '/cart')).status).toBe(204);
  });
});
