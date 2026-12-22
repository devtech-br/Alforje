import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { createTestApp, tokenFor } from '../../test/app.ts';
import { clearDatabase, holdingRow, openTestDatabase } from '../../test/database.ts';
import { createStore, createUser } from '../../test/factories/index.ts';
import type { StoreStatus } from '../generated/prisma/enums.ts';

const { prisma, close } = openTestDatabase();
const app = createTestApp({ prisma });

let token: string;

beforeEach(async () => {
  await clearDatabase(prisma);
  token = await tokenFor(await createUser(prisma, { role: 'ADMIN' }));
});
afterAll(close);

const post = (url: string) =>
  request(app)
    .post(`/api/v1/admin${url}`)
    .auth(token, { type: 'bearer' })
    .then((resposta) => resposta);

const ROUTES = [
  '/stores/:id/approve',
  '/stores/:id/block',
  '/stores/:id/unblock',
  '/users/:id/block',
  '/users/:id/unblock',
];

describe.each(ROUTES)('POST /admin%s', (route) => {
  const url = (id: string) => route.replace(':id', id);

  it('responde 401 sem token', async () => {
    const resposta = await request(app).post(`/api/v1/admin${url(randomUUID())}`);
    expect(resposta.status).toBe(401);
  });

  it.each(['CUSTOMER', 'STORE_OWNER', 'COURIER'] as const)('responde 403 para %s', async (role) => {
    token = await tokenFor(await createUser(prisma, { role }));
    expect((await post(url(randomUUID()))).status).toBe(403);
  });

  it('responde 404 para um id que não existe', async () => {
    for (const id of [randomUUID(), 'abc']) expect((await post(url(id))).status).toBe(404);
  });
});

describe('o status da loja', () => {
  it.each([
    ['approve', 'PENDENTE', 'ATIVA'],
    ['block', 'ATIVA', 'BLOQUEADA'],
    ['unblock', 'BLOQUEADA', 'ATIVA'],
  ] as [string, StoreStatus, StoreStatus][])('%s: de %s para %s', async (action, from, to) => {
    const { id } = await createStore(prisma, { name: 'Zé', slug: 'ze', status: from });
    const resposta = await post(`/stores/${id}/${action}`);
    expect(resposta.status).toBe(200);
    expect(resposta.body).toEqual({ store: { id, name: 'Zé', slug: 'ze', status: to } });
    expect(await prisma.store.findFirst()).toMatchObject({ status: to });
  });

  it.each([
    ['approve', 'ATIVA'],
    ['approve', 'BLOQUEADA'],
    ['block', 'PENDENTE'],
    ['block', 'BLOQUEADA'],
    ['unblock', 'PENDENTE'],
    ['unblock', 'ATIVA'],
  ] as [string, StoreStatus][])('%s não vale para uma loja %s', async (action, status) => {
    const { id } = await createStore(prisma, { status });
    const resposta = await post(`/stores/${id}/${action}`);
    expect(resposta.status).toBe(409);
    expect(resposta.body.error.code).toBe('INVALID_STATUS_TRANSITION');
    expect(await prisma.store.findFirst()).toMatchObject({ status });
  });

  it('tira a loja bloqueada da vista dos clientes', async () => {
    const { id } = await createStore(prisma, { slug: 'ze' });
    await post(`/stores/${id}/block`);
    expect((await request(app).get('/api/v1/stores/ze')).status).toBe(404);
  });
});

describe('o status da pessoa', () => {
  it('bloqueia e encerra as sessões dela, e só as dela', async () => {
    const ana = await createUser(prisma, { name: 'Ana', email: 'ana@example.com' });
    const bia = await createUser(prisma);
    for (const { id: userId } of [ana, bia]) {
      const expiresAt = new Date(Date.now() + 60_000);
      await prisma.refreshToken.create({ data: { userId, tokenHash: userId, expiresAt } });
    }
    const resposta = await post(`/users/${ana.id}/block`);
    expect(resposta.status).toBe(200);
    expect(resposta.body).toEqual({
      user: {
        id: ana.id,
        name: 'Ana',
        email: 'ana@example.com',
        role: 'CUSTOMER',
        status: 'BLOQUEADO',
      },
    });
    const active = await prisma.refreshToken.findMany({ where: { revokedAt: null } });
    expect(active.map(({ userId }) => userId)).toEqual([bia.id]);
  });

  it('desbloqueia', async () => {
    const { id } = await createUser(prisma, { status: 'BLOQUEADO' });
    expect((await post(`/users/${id}/unblock`)).body.user.status).toBe('ATIVO');
  });

  it('recusa bloquear quem já está bloqueado e desbloquear quem está ativo', async () => {
    const ativo = await createUser(prisma);
    const bloqueado = await createUser(prisma, { status: 'BLOQUEADO' });
    for (const url of [`/users/${bloqueado.id}/block`, `/users/${ativo.id}/unblock`]) {
      const resposta = await post(url);
      expect(resposta.status).toBe(409);
      expect(resposta.body.error.code).toBe('INVALID_STATUS_TRANSITION');
    }
  });

  it('não bloqueia um administrador, nem ele mesmo', async () => {
    const outro = await createUser(prisma, { role: 'ADMIN' });
    const eu = await prisma.user.findFirstOrThrow({ where: { id: { not: outro.id } } });
    for (const { id } of [outro, eu]) {
      const resposta = await post(`/users/${id}/block`);
      expect(resposta.status).toBe(409);
      expect(resposta.body.error.code).toBe('CANNOT_BLOCK_ADMIN');
    }
    expect(await prisma.user.count({ where: { status: 'BLOQUEADO' } })).toBe(0);
  });

  it('aceita só um de dois cliques que chegam juntos', async () => {
    const { id } = await createUser(prisma);
    const respostas = await holdingRow(prisma, 'users', id, () => [
      post(`/users/${id}/block`),
      post(`/users/${id}/block`),
    ]);
    expect(respostas.map(({ status }) => status).sort()).toEqual([200, 409]);
  });
});
