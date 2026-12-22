import { randomUUID } from 'node:crypto';
import request, { type Response } from 'supertest';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { createTestApp, tokenFor } from '../../test/app.ts';
import { clearDatabase, holdingRow, openTestDatabase } from '../../test/database.ts';
import {
  createMenuCategory,
  createMenuItem,
  createStore,
  createUser,
} from '../../test/factories/index.ts';
import type { MenuCategory, Store } from '../generated/prisma/client.ts';

const { prisma, close } = openTestDatabase();
const app = createTestApp({ prisma });
const CATEGORIES = '/api/v1/my-store/menu/categories';
const ITEMS = '/api/v1/my-store/menu/items';

let loja: Store;
let pratos: MenuCategory;
let token: string;

beforeEach(async () => {
  await clearDatabase(prisma);
  loja = await createStore(prisma, { slug: 'fogao' });
  pratos = await createMenuCategory(prisma, { storeId: loja.id, name: 'Pratos', position: 0 });
  token = await tokenFor({ id: loja.ownerId, role: 'STORE_OWNER' });
});
afterAll(close);

type Method = 'get' | 'post' | 'put' | 'delete';
const call = (method: Method, url: string, body?: object) =>
  request(app)[method](url).auth(token, { type: 'bearer' }).send(body);
const fields = ({ body }: Response) =>
  body.error.details.map(({ field }: { field: string }) => field);
const prato = (changes: object = {}) => ({
  menuCategoryId: pratos.id,
  name: 'Feijoada',
  description: 'Com couve.',
  priceCents: 3890,
  ...changes,
});

describe('GET /stores/:slug/menu', () => {
  const read = (slug = 'fogao') => request(app).get(`/api/v1/stores/${slug}/menu`);

  it('mostra as categorias na ordem da loja e os itens em ordem alfabética', async () => {
    const bebidas = await createMenuCategory(prisma, {
      storeId: loja.id,
      name: 'Bebidas',
      position: 1,
    });
    const suco = await createMenuItem(prisma, { menuCategoryId: bebidas.id, name: 'Suco' });
    const agua = await createMenuItem(prisma, { menuCategoryId: bebidas.id, name: 'Água' });
    const feijoada = await createMenuItem(prisma, {
      menuCategoryId: pratos.id,
      name: 'Feijoada',
      isAvailable: false,
    });
    const publico = ({ id, name, menuCategoryId, isAvailable }: typeof suco) => ({
      id,
      menuCategoryId,
      name,
      description: '',
      priceCents: 1000,
      photoUrl: null,
      isAvailable,
    });
    const resposta = await read();
    expect(resposta.status).toBe(200);
    expect(resposta.body).toEqual({
      categories: [
        // O item indisponível aparece, marcado: o cliente vê que ele existe.
        { id: pratos.id, name: 'Pratos', position: 0, items: [publico(feijoada)] },
        { id: bebidas.id, name: 'Bebidas', position: 1, items: [publico(agua), publico(suco)] },
      ],
    });
  });

  it('esconde as categorias vazias e os pratos das outras lojas', async () => {
    await createMenuItem(prisma);
    expect((await read()).body).toEqual({ categories: [] });
  });

  it('responde 404 para loja que não existe ou não está ativa', async () => {
    const { slug } = await createStore(prisma, { status: 'BLOQUEADA' });
    for (const endereco of [slug, 'nao-existe', '%00']) {
      expect((await read(endereco)).status).toBe(404);
    }
  });
});

describe('quem pode mudar o cardápio', () => {
  const rotas: [Method, string][] = [
    ['get', CATEGORIES],
    ['post', CATEGORIES],
    ['put', `${CATEGORIES}/${randomUUID()}`],
    ['delete', `${CATEGORIES}/${randomUUID()}`],
    ['post', ITEMS],
    ['put', `${ITEMS}/${randomUUID()}`],
    ['delete', `${ITEMS}/${randomUUID()}`],
  ];

  it.each(rotas)('%s %s: 401 sem token e 403 para cliente', async (method, url) => {
    expect((await request(app)[method](url)).status).toBe(401);
    token = await tokenFor(await createUser(prisma));
    expect((await call(method, url)).status).toBe(403);
  });

  it('responde 404 para um lojista sem loja', async () => {
    token = await tokenFor(await createUser(prisma, { role: 'STORE_OWNER' }));
    expect((await call('get', CATEGORIES)).status).toBe(404);
    expect((await call('post', CATEGORIES, { name: 'Doces' })).status).toBe(404);
  });
});

describe('categorias da minha loja', () => {
  it('mostra também as vazias, mesmo com a loja pendente', async () => {
    await prisma.store.update({ where: { id: loja.id }, data: { status: 'PENDENTE' } });
    await createMenuCategory(prisma); // de outra loja
    expect((await call('get', CATEGORIES)).body).toEqual({
      categories: [{ id: pratos.id, name: 'Pratos', position: 0, items: [] }],
    });
  });

  it('cria no fim da lista', async () => {
    const resposta = await call('post', CATEGORIES, { name: ' Bebidas ' });
    expect(resposta.status).toBe(201);
    expect(resposta.body).toEqual({
      category: { id: expect.any(String), name: 'Bebidas', position: 1 },
    });
  });

  it('cria a primeira na posição zero, e aceita uma posição escolhida', async () => {
    await prisma.menuCategory.deleteMany();
    expect((await call('post', CATEGORIES, { name: 'A' })).body.category.position).toBe(0);
    const { body } = await call('post', CATEGORIES, { name: 'B', position: 7 });
    expect(body.category.position).toBe(7);
  });

  it('troca o nome e mantém a posição quando ela não vem', async () => {
    await prisma.menuCategory.update({ where: { id: pratos.id }, data: { position: 4 } });
    const resposta = await call('put', `${CATEGORIES}/${pratos.id}`, { name: 'Principais' });
    expect(resposta.status).toBe(200);
    expect(resposta.body.category).toEqual({ id: pratos.id, name: 'Principais', position: 4 });
  });

  it('recusa um nome que a loja já usa, mas deixa salvar o próprio nome', async () => {
    const criada = await call('post', CATEGORIES, { name: 'Pratos' });
    expect(criada.status).toBe(409);
    expect(criada.body.error.code).toBe('MENU_CATEGORY_NAME_TAKEN');
    const bebidas = await createMenuCategory(prisma, { storeId: loja.id, name: 'Bebidas' });
    const url = `${CATEGORIES}/${bebidas.id}`;
    expect((await call('put', url, { name: 'Pratos' })).status).toBe(409);
    expect((await call('put', url, { name: 'Bebidas', position: 2 })).status).toBe(200);
  });

  it('deixa duas lojas usarem o mesmo nome', async () => {
    await createMenuCategory(prisma, { name: 'Bebidas' });
    expect((await call('post', CATEGORIES, { name: 'Bebidas' })).status).toBe(201);
  });

  it('cria uma categoria só quando dois cliques chegam juntos', async () => {
    const respostas = await holdingRow(prisma, 'stores', loja.id, () => [
      call('post', CATEGORIES, { name: 'Doces' }),
      call('post', CATEGORIES, { name: 'Doces' }),
    ]);
    expect(respostas.map(({ status }) => status).sort()).toEqual([201, 409]);
  });

  it('apaga uma categoria vazia', async () => {
    expect((await call('delete', `${CATEGORIES}/${pratos.id}`)).status).toBe(204);
    expect(await prisma.menuCategory.count()).toBe(0);
  });

  it('não apaga uma categoria com itens', async () => {
    await createMenuItem(prisma, { menuCategoryId: pratos.id });
    const resposta = await call('delete', `${CATEGORIES}/${pratos.id}`);
    expect(resposta.status).toBe(409);
    expect(resposta.body.error.code).toBe('MENU_CATEGORY_NOT_EMPTY');
    expect(await prisma.menuItem.count()).toBe(1);
  });

  it('não perde um item criado enquanto a categoria é apagada', async () => {
    const [apagar, criar] = await holdingRow(prisma, 'stores', loja.id, () => [
      call('delete', `${CATEGORIES}/${pratos.id}`),
      call('post', ITEMS, prato()),
    ]);
    // Um dos dois chega antes. O outro precisa ser recusado.
    expect([
      [204, 422],
      [409, 201],
    ]).toContainEqual([apagar?.status, criar?.status]);
  });

  it.each([
    ['sem nome', { name: '' }, 'name'],
    ['nome longo demais', { name: 'a'.repeat(61) }, 'name'],
    ['posição negativa', { name: 'A', position: -1 }, 'position'],
    ['posição quebrada', { name: 'A', position: 1.5 }, 'position'],
  ])('recusa %s', async (_caso, corpo, campo) => {
    const resposta = await call('post', CATEGORIES, corpo);
    expect(resposta.status).toBe(422);
    expect(fields(resposta)).toEqual([campo]);
  });
});

describe('itens da minha loja', () => {
  it('cria o item, disponível se nada for dito', async () => {
    const resposta = await call('post', ITEMS, prato());
    expect(resposta.status).toBe(201);
    expect(resposta.body).toEqual({
      item: { id: expect.any(String), ...prato(), photoUrl: null, isAvailable: true },
    });
  });

  it('aceita um item sem descrição', async () => {
    const { body } = await call('post', ITEMS, prato({ description: undefined }));
    expect(body.item.description).toBe('');
  });

  it('troca os dados e pode mudar o item de categoria', async () => {
    const bebidas = await createMenuCategory(prisma, { storeId: loja.id });
    const { id } = await createMenuItem(prisma, { menuCategoryId: pratos.id });
    const novo = prato({ menuCategoryId: bebidas.id, name: 'Suco', isAvailable: false });
    const resposta = await call('put', `${ITEMS}/${id}`, novo);
    expect(resposta.status).toBe(200);
    expect(resposta.body.item).toEqual({ id, ...novo, photoUrl: null });
  });

  it('apaga o item', async () => {
    const { id } = await createMenuItem(prisma, { menuCategoryId: pratos.id });
    expect((await call('delete', `${ITEMS}/${id}`)).status).toBe(204);
    expect(await prisma.menuItem.count()).toBe(0);
  });

  it('recusa a categoria de outra loja, ao criar e ao trocar', async () => {
    const outra = await createMenuCategory(prisma);
    const { id } = await createMenuItem(prisma, { menuCategoryId: pratos.id });
    const corpo = prato({ menuCategoryId: outra.id });
    for (const resposta of [
      await call('post', ITEMS, corpo),
      await call('put', `${ITEMS}/${id}`, corpo),
    ]) {
      expect(resposta.status).toBe(422);
      expect(fields(resposta)).toEqual(['menuCategoryId']);
    }
    expect(await prisma.menuItem.count({ where: { menuCategoryId: outra.id } })).toBe(0);
  });

  it.each([
    ['sem categoria', { menuCategoryId: undefined }, 'menuCategoryId'],
    ['sem nome', { name: '' }, 'name'],
    ['nome longo demais', { name: 'a'.repeat(81) }, 'name'],
    ['descrição longa demais', { description: 'a'.repeat(301) }, 'description'],
    ['preço zero', { priceCents: 0 }, 'priceCents'],
    ['preço com centavo quebrado', { priceCents: 10.5 }, 'priceCents'],
    ['preço em texto', { priceCents: '1000' }, 'priceCents'],
    ['preço alto demais', { priceCents: 1_000_001 }, 'priceCents'],
    ['disponível que não é sim ou não', { isAvailable: 'sim' }, 'isAvailable'],
  ])('recusa %s', async (_caso, troca, campo) => {
    const resposta = await call('post', ITEMS, prato(troca));
    expect(resposta.status).toBe(422);
    expect(fields(resposta)).toEqual([campo]);
    expect(await prisma.menuItem.count()).toBe(0);
  });
});

describe('o que é de outra loja', () => {
  it.each(['de outra loja', 'que não existe', 'com um id malformado'])(
    'responde 404 para categoria e item %s, sem mudar nada',
    async (caso) => {
      const item = await createMenuItem(prisma);
      const idDe = (id: string) =>
        caso === 'de outra loja' ? id : caso === 'que não existe' ? randomUUID() : 'abc';
      const categoria = `${CATEGORIES}/${idDe(item.menuCategoryId)}`;
      const url = `${ITEMS}/${idDe(item.id)}`;
      for (const resposta of [
        await call('put', categoria, { name: 'Minha' }),
        await call('delete', categoria),
        await call('put', url, prato()),
        await call('delete', url),
      ]) {
        expect(resposta.status).toBe(404);
      }
      expect(await prisma.menuItem.findUnique({ where: { id: item.id } })).toEqual(item);
    },
  );
});
