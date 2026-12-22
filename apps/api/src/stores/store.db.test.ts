import { randomUUID } from 'node:crypto';
import request, { type Response } from 'supertest';
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createTestApp, tokenFor } from '../../test/app.ts';
import { clearDatabase, openTestDatabase } from '../../test/database.ts';
import {
  createAddress,
  createDistrict,
  createMenuCategory,
  createMenuItem,
  createStore,
  createUser,
} from '../../test/factories/index.ts';

const { prisma, close } = openTestDatabase();
const app = createTestApp({ prisma });

beforeEach(async () => {
  await clearDatabase(prisma);
  // Sexta-feira, 15/01/2027, meio-dia em Brasília. Só a data é falsa: o resto do relógio anda.
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2027-01-15T12:00:00-03:00') });
});
afterEach(() => vi.useRealTimers());
afterAll(close);

const list = (query: object = {}, token?: string) => {
  const requisicao = request(app).get('/api/v1/stores').query(query);
  return token ? requisicao.auth(token, { type: 'bearer' }) : requisicao;
};
const names = ({ body }: Response) => body.stores.map(({ name }: { name: string }) => name);
const fields = ({ body }: Response) =>
  body.error.details.map(({ field }: { field: string }) => field);

/** Abre a loja às sextas, das 11:00 às 15:00. */
const openToday = (storeId: string) =>
  prisma.openingHour.create({
    data: { storeId, weekday: 5, opensAt: '11:00', closesAt: '15:00' },
  });

describe('GET /stores', () => {
  it('mostra a loja para quem não entrou na conta, sem taxa nem tempo', async () => {
    const loja = await createStore(prisma, {
      name: 'Pastel do Zé',
      category: 'PASTEL',
      minOrderCents: 1500,
      ratingAvg: 4.5,
      ratingCount: 2,
    });
    await openToday(loja.id);
    const resposta = await list();
    expect(resposta.status).toBe(200);
    expect(resposta.body).toEqual({
      stores: [
        {
          id: loja.id,
          name: 'Pastel do Zé',
          slug: loja.slug,
          category: 'PASTEL',
          logoUrl: null,
          district: { id: loja.districtId, name: expect.any(String) },
          minOrderCents: 1500,
          ratingAvg: 4.5,
          ratingCount: 2,
          isOpen: true,
          delivery: null,
        },
      ],
      pagination: { page: 1, pageSize: 20, total: 1, totalPages: 1 },
    });
  });

  it('esconde as lojas pendentes e as bloqueadas', async () => {
    await createStore(prisma, { status: 'PENDENTE' });
    await createStore(prisma, { status: 'BLOQUEADA' });
    expect((await list()).body).toEqual({
      stores: [],
      pagination: { page: 1, pageSize: 20, total: 0, totalPages: 0 },
    });
  });

  it('põe as abertas primeiro, depois a melhor nota e depois o nome', async () => {
    await createStore(prisma, { name: 'Fechada', ratingAvg: 5 });
    for (const [name, ratingAvg] of [
      ['Baião', 4],
      ['Água na Boca', 4],
      ['Zebu', 4.8],
    ] as const) {
      await openToday((await createStore(prisma, { name, ratingAvg })).id);
    }
    const resposta = await list();
    expect(names(resposta)).toEqual(['Zebu', 'Água na Boca', 'Baião', 'Fechada']);
    expect(resposta.body.stores[3].isOpen).toBe(false);
  });

  it('filtra pela categoria', async () => {
    await createStore(prisma, { name: 'Pizzaria', category: 'PIZZA' });
    await createStore(prisma, { name: 'Lanchonete', category: 'LANCHES' });
    expect(names(await list({ category: 'PIZZA' }))).toEqual(['Pizzaria']);
  });

  describe('busca', () => {
    it.each(['acai', 'AÇAÍ', '  açaí ', 'aça', 'ac\u0327ai\u0301'])(
      'acha pelo nome da loja, sem ligar para acento nem maiúscula (%j)',
      async (search) => {
        await createStore(prisma, { name: 'Casa do Açaí' });
        await createStore(prisma, { name: 'Outra' });
        expect(names(await list({ search }))).toEqual(['Casa do Açaí']);
      },
    );

    it('acha pelo nome de um prato, e a loja aparece uma vez só', async () => {
      const loja = await createStore(prisma, { name: 'Fogão' });
      const { id } = await createMenuCategory(prisma, { storeId: loja.id });
      await createMenuItem(prisma, { menuCategoryId: id, name: 'Pão de queijo' });
      await createMenuItem(prisma, { menuCategoryId: id, name: 'Pão na chapa' });
      await createStore(prisma, { name: 'Outra' });
      expect(names(await list({ search: 'pao' }))).toEqual(['Fogão']);
    });

    it('não conta um prato indisponível', async () => {
      await createMenuItem(prisma, { name: 'Coxinha', isAvailable: false });
      expect(names(await list({ search: 'coxinha' }))).toEqual([]);
    });

    it.each(['%', '_', '\\', "'", '％', '＿'])('trata %j como um texto comum', async (search) => {
      await createStore(prisma, { name: 'Loja Comum' });
      await createStore(prisma, { name: `Loja ${search} Especial` });
      expect(names(await list({ search }))).toEqual([`Loja ${search} Especial`]);
    });

    it('mostra tudo quando o texto está vazio', async () => {
      await createStore(prisma);
      expect(names(await list({ search: '  ' }))).toHaveLength(1);
    });

    it('soma com o filtro de categoria', async () => {
      await createStore(prisma, { name: 'Bom Sabor', category: 'PIZZA' });
      await createStore(prisma, { name: 'Bom Gosto', category: 'MASSAS' });
      expect(names(await list({ search: 'bom', category: 'MASSAS' }))).toEqual(['Bom Gosto']);
    });
  });

  describe('com um endereço escolhido', () => {
    it('calcula a taxa e o tempo e esconde quem não entrega ali', async () => {
      const ana = await createUser(prisma);
      const casa = await createAddress(prisma, { userId: ana.id, x: 6, y: 6 });
      await createStore(prisma, {
        name: 'No limite',
        x: 9,
        y: 10, // 5 km de distância: 3² + 4² = 5²
        deliveryRadiusKm: 5,
        avgPrepMinutes: 20,
      });
      await createStore(prisma, { name: 'Longe', x: 9, y: 10, deliveryRadiusKm: 4 });
      const resposta = await list({ addressId: casa.id }, await tokenFor(ana));
      expect(names(resposta)).toEqual(['No limite']);
      expect(resposta.body.stores[0].delivery).toEqual({ feeCents: 1150, etaMinutes: 35 });
      expect(resposta.body.pagination.total).toBe(1);
    });

    it('responde 401 sem login', async () => {
      const casa = await createAddress(prisma);
      expect((await list({ addressId: casa.id })).status).toBe(401);
    });

    it('responde 403 para quem não é cliente', async () => {
      const lojista = await createUser(prisma, { role: 'STORE_OWNER' });
      expect((await list({ addressId: randomUUID() }, await tokenFor(lojista))).status).toBe(403);
    });

    it('responde 404 para o endereço de outra pessoa', async () => {
      const casa = await createAddress(prisma);
      const token = await tokenFor(await createUser(prisma));
      expect((await list({ addressId: casa.id }, token)).status).toBe(404);
    });
  });

  describe('páginas', () => {
    it('divide a lista sem repetir nem perder loja', async () => {
      for (const name of ['A', 'B', 'C']) await createStore(prisma, { name });
      const primeira = await list({ page: 1, pageSize: 2 });
      const segunda = await list({ page: 2, pageSize: 2 });
      expect([names(primeira), names(segunda)]).toEqual([['A', 'B'], ['C']]);
      expect(segunda.body.pagination).toEqual({ page: 2, pageSize: 2, total: 3, totalPages: 2 });
    });

    it('devolve uma lista vazia depois da última página', async () => {
      await createStore(prisma);
      const resposta = await list({ page: 9 });
      expect(resposta.status).toBe(200);
      expect(names(resposta)).toEqual([]);
      expect(resposta.body.pagination.total).toBe(1);
    });
  });

  it.each([
    ['página zero', { page: 0 }, 'page'],
    ['página que não é número', { page: 'dois' }, 'page'],
    ['página quebrada', { page: '1.5' }, 'page'],
    ['página vazia', { page: '' }, 'page'],
    ['página grande demais', { pageSize: 51 }, 'pageSize'],
    ['categoria que não existe', { category: 'SUSHI' }, 'category'],
    ['busca longa demais', { search: 'a'.repeat(81) }, 'search'],
    ['busca com caractere que o banco não aceita', { search: 'a\u0000' }, 'search'],
    ['busca repetida', { search: ['a', 'b'] }, 'search'],
  ])('recusa %s', async (_caso, query, campo) => {
    const resposta = await list(query);
    expect(resposta.status).toBe(422);
    expect(resposta.body.error.code).toBe('VALIDATION_ERROR');
    expect(fields(resposta)).toEqual([campo]);
  });

  it('recusa um endereço que não é um id', async () => {
    const resposta = await list({ addressId: 'casa' }, await tokenFor(await createUser(prisma)));
    expect(resposta.status).toBe(422);
    expect(fields(resposta)).toEqual(['addressId']);
  });
});

describe('GET /stores/:slug', () => {
  it('mostra os dados e os horários da loja, em ordem', async () => {
    const centro = await createDistrict(prisma, { name: 'Centro' });
    const loja = await createStore(prisma, { slug: 'pastel-do-ze', districtId: centro.id });
    const horario = { storeId: loja.id, opensAt: '18:00', closesAt: '02:00' };
    await prisma.openingHour.createMany({
      data: [
        { ...horario, weekday: 6 },
        { ...horario, weekday: 5 },
        { ...horario, weekday: 5, opensAt: '11:00', closesAt: '15:00' },
      ],
    });
    const resposta = await request(app).get('/api/v1/stores/pastel-do-ze');
    expect(resposta.status).toBe(200);
    expect(resposta.body).toEqual({
      store: {
        id: loja.id,
        name: 'Loja de Teste',
        slug: 'pastel-do-ze',
        category: 'LANCHES',
        logoUrl: null,
        district: { id: centro.id, name: 'Centro' },
        street: 'Rua da Loja',
        number: '1',
        deliveryRadiusKm: 5,
        minOrderCents: 0,
        avgPrepMinutes: 20,
        ratingAvg: 0,
        ratingCount: 0,
        openingHours: [
          { weekday: 5, opensAt: '11:00', closesAt: '15:00' },
          { weekday: 5, opensAt: '18:00', closesAt: '02:00' },
          { weekday: 6, opensAt: '18:00', closesAt: '02:00' },
        ],
        isOpen: true,
      },
    });
  });

  it.each(['PENDENTE', 'BLOQUEADA'] as const)('responde 404 para loja %s', async (status) => {
    const { slug } = await createStore(prisma, { status });
    const resposta = await request(app).get(`/api/v1/stores/${slug}`);
    expect(resposta.status).toBe(404);
    expect(resposta.body.error.message).toBe('Loja não encontrada.');
  });

  it.each(['nao-existe', '%00', 'a%20b'])('responde 404 para o slug %s', async (slug) => {
    expect((await request(app).get(`/api/v1/stores/${slug}`)).status).toBe(404);
  });
});
