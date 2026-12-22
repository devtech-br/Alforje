import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { createTestApp, tokenFor } from '../../test/app.ts';
import { clearDatabase, holdingRow, openTestDatabase } from '../../test/database.ts';
import {
  createDeliveredOrder,
  createOrder,
  createReview,
  createStore,
  createUser,
} from '../../test/factories/index.ts';
import type { Order, Store, User } from '../generated/prisma/client.ts';
import type { OrderStatus } from '../generated/prisma/enums.ts';
import { reviewDeadline } from './review.service.ts';

const { prisma, close } = openTestDatabase();
const app = createTestApp({ prisma });

let ana: User;
let token: string;
let loja: Store;
let pedido: Order;

beforeEach(async () => {
  await clearDatabase(prisma);
  ana = await createUser(prisma, { name: 'Ana Souza' });
  token = await tokenFor(ana);
  loja = await createStore(prisma, { slug: 'ze' });
  pedido = await createDeliveredOrder(prisma, { customerId: ana.id, storeId: loja.id });
});
afterAll(close);

const notas = { storeRating: 4, deliveryRating: 5 };
const review = (body: object = notas, orderId = pedido.id) =>
  request(app)
    .post(`/api/v1/orders/${orderId}/review`)
    .auth(token, { type: 'bearer' })
    .send(body)
    .then((resposta) => resposta);
const list = (query = '', slug = 'ze') =>
  request(app).get(`/api/v1/stores/${slug}/reviews${query}`);
const ratingNow = () =>
  prisma.store.findUnique({
    where: { id: loja.id },
    select: { ratingAvg: true, ratingCount: true },
  });
const HOUR_MS = 60 * 60_000;

describe('POST /orders/:id/review', () => {
  it('guarda as duas notas e o comentário', async () => {
    const resposta = await review({ ...notas, comment: '  Chegou quentinho.  ' });
    expect(resposta.status).toBe(201);
    expect(resposta.body.review).toEqual({
      id: expect.any(String),
      storeRating: 4,
      deliveryRating: 5,
      comment: 'Chegou quentinho.',
      createdAt: expect.any(String),
    });
    expect(await prisma.review.findFirst()).toMatchObject({ orderId: pedido.id, ...notas });
  });

  it('exige login de cliente', async () => {
    const url = `/api/v1/orders/${pedido.id}/review`;
    expect((await request(app).post(url).send(notas)).status).toBe(401);
    token = await tokenFor({ id: loja.ownerId, role: 'STORE_OWNER' });
    expect((await review()).status).toBe(403);
  });

  it('responde 404 para o pedido de outra pessoa', async () => {
    const daBia = await createDeliveredOrder(prisma);
    for (const id of [daBia.id, randomUUID(), 'abc']) {
      expect((await review(notas, id)).status).toBe(404);
    }
    expect(await prisma.review.count()).toBe(0);
  });

  it.each([0, 6, 4.5, '5', null, undefined])('recusa a nota %s', async (ruim) => {
    for (const campo of ['storeRating', 'deliveryRating']) {
      const resposta = await review({ ...notas, [campo]: ruim });
      expect(resposta.status).toBe(422);
      expect(resposta.body.error.details[0].field).toBe(campo);
    }
  });

  it.each([1, 5])('aceita a nota %i, que é o limite', async (nota) => {
    expect((await review({ storeRating: nota, deliveryRating: nota })).status).toBe(201);
  });

  it('aceita comentário de 500 caracteres e recusa o de 501', async () => {
    const longo = await review({ ...notas, comment: 'a'.repeat(501) });
    expect(longo.status).toBe(422);
    expect(longo.body.error.details[0].field).toBe('comment');
    expect((await review({ ...notas, comment: 'a'.repeat(500) })).status).toBe(201);
  });

  it('troca as quebras de linha do comentário por espaços', async () => {
    const { body } = await review({ ...notas, comment: 'Muito bom!\r\n\r\nVolto sempre.' });
    expect(body.review.comment).toBe('Muito bom! Volto sempre.');
  });

  it.each([undefined, null, '', '  \n '])('sem comentário (%j), guarda null', async (comment) => {
    expect((await review({ ...notas, comment })).body.review.comment).toBeNull();
  });

  it.each([
    'CRIADO',
    'PAGO',
    'ACEITO',
    'EM_PREPARO',
    'PRONTO',
    'A_CAMINHO',
    'CANCELADO',
  ] satisfies OrderStatus[])('recusa um pedido %s', async (status) => {
    const { id } = await createOrder(prisma, { customerId: ana.id, storeId: loja.id, status });
    const resposta = await review(notas, id);
    expect(resposta.status).toBe(409);
    expect(resposta.body.error.code).toBe('ORDER_NOT_DELIVERED');
  });
});

describe('o prazo de 7 dias', () => {
  it('vai até o fim do sétimo dia, no horário de Brasília', () => {
    const fim = new Date('2027-01-23T03:00:00Z'); // 23/01 às 00:00 de Brasília
    expect(reviewDeadline(new Date('2027-01-15T03:00:00Z'))).toEqual(fim); // 15/01 às 00:00
    expect(reviewDeadline(new Date('2027-01-16T02:59:59Z'))).toEqual(fim); // 15/01 às 23:59
  });

  it('aceita dentro do prazo e recusa depois', async () => {
    const entregueHa = async (hours: number) =>
      (
        await createDeliveredOrder(prisma, {
          customerId: ana.id,
          storeId: loja.id,
          deliveredAt: new Date(Date.now() - hours * HOUR_MS),
        })
      ).id;
    expect((await review(notas, await entregueHa(7 * 24))).status).toBe(201);
    const atrasada = await review(notas, await entregueHa(8 * 24));
    expect(atrasada.status).toBe(409);
    expect(atrasada.body.error.code).toBe('REVIEW_DEADLINE_PASSED');
  });
});

describe('uma avaliação por pedido', () => {
  it('recusa a segunda e mantém a primeira', async () => {
    await review();
    const resposta = await review({ storeRating: 1, deliveryRating: 1 });
    expect(resposta.status).toBe(409);
    expect(resposta.body.error.code).toBe('ORDER_ALREADY_REVIEWED');
    expect(await prisma.review.findMany()).toMatchObject([notas]);
    expect(await ratingNow()).toEqual({ ratingAvg: 4, ratingCount: 1 });
  });

  it('aceita só um de dois cliques que chegam juntos', async () => {
    const respostas = await holdingRow(prisma, 'stores', loja.id, () => [review(), review()]);
    expect(respostas.map(({ status }) => status).sort()).toEqual([201, 409]);
  });
});

describe('a média da loja', () => {
  it('é a média de todas as notas da loja, e só dela', async () => {
    const antigo = await createDeliveredOrder(prisma, { storeId: loja.id });
    await createReview(prisma, { orderId: antigo.id, storeRating: 1 });
    await createReview(prisma, { storeRating: 1 }); // de outra loja
    await review({ storeRating: 4, deliveryRating: 1 });
    expect(await ratingNow()).toEqual({ ratingAvg: 2.5, ratingCount: 2 });
  });

  it('conta as duas avaliações que chegam juntas', async () => {
    const outro = await createDeliveredOrder(prisma, { customerId: ana.id, storeId: loja.id });
    const respostas = await holdingRow(prisma, 'stores', loja.id, () => [
      review({ storeRating: 5, deliveryRating: 5 }),
      review({ storeRating: 2, deliveryRating: 5 }, outro.id),
    ]);
    expect(respostas.map(({ status }) => status)).toEqual([201, 201]);
    expect(await ratingNow()).toEqual({ ratingAvg: 3.5, ratingCount: 2 });
  });
});

describe('GET /stores/:slug/reviews', () => {
  it('mostra as avaliações sem login, da mais nova para a mais antiga', async () => {
    const antigo = await createDeliveredOrder(prisma, { storeId: loja.id });
    await createReview(prisma, {
      orderId: antigo.id,
      storeRating: 2,
      createdAt: new Date('2026-01-01'),
    });
    await createReview(prisma, { orderId: pedido.id, comment: 'Ótimo' });
    await createReview(prisma); // de outra loja
    const resposta = await list();
    expect(resposta.status).toBe(200);
    expect(resposta.body).toEqual({
      reviews: [
        {
          id: expect.any(String),
          customerFirstName: 'Ana',
          storeRating: 5,
          comment: 'Ótimo',
          createdAt: expect.any(String),
        },
        {
          id: expect.any(String),
          customerFirstName: 'Pessoa',
          storeRating: 2,
          comment: null,
          createdAt: '2026-01-01T00:00:00.000Z',
        },
      ],
      pagination: { page: 1, pageSize: 20, total: 2, totalPages: 1 },
    });
  });

  it('divide em páginas', async () => {
    for (const storeRating of [1, 2, 3]) {
      const { id } = await createDeliveredOrder(prisma, { storeId: loja.id });
      const createdAt = new Date(Date.UTC(2026, 0, storeRating));
      await createReview(prisma, { orderId: id, storeRating, createdAt });
    }
    const { body } = await list('?page=2&pageSize=2');
    expect(body.reviews.map((one: { storeRating: number }) => one.storeRating)).toEqual([1]);
    expect(body.pagination).toEqual({ page: 2, pageSize: 2, total: 3, totalPages: 2 });
    expect((await list('?pageSize=51')).status).toBe(422);
  });

  it('responde 404 para uma loja que não existe ou não está ativa', async () => {
    await createStore(prisma, { slug: 'fechou', status: 'BLOQUEADA' });
    for (const slug of ['nao-existe', 'fechou', '%00']) {
      expect((await list('', slug)).status).toBe(404);
    }
  });
});
