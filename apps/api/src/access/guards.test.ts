import express from 'express';
import request from 'supertest';
import { expect, it } from 'vitest';
import { errorHandler } from '../errors/error-handler.ts';
import type { Role } from '../generated/prisma/client.ts';
import { signAccessToken } from './access-token.ts';
import { currentUser, requireAuth, requireRole } from './guards.ts';

const SECRET = 'um-segredo-de-teste-com-mais-de-32-letras';
const ID = '6a4e8f0c-0f0e-4a53-9c57-3b1f0d6c2a11';

// Uma API pequena, só com as rotas que interessam aqui.
const app = express();
app.get('/conta', requireAuth(SECRET), (_req, res) => {
  res.json(currentUser(res));
});
app.get('/loja', requireAuth(SECRET), requireRole('STORE_OWNER', 'ADMIN'), (_req, res) => {
  res.json({ ok: true });
});
app.use(errorHandler);

const bearer = async (role: Role) => `Bearer ${await signAccessToken({ id: ID, role }, SECRET)}`;

it('deixa passar quem tem um token válido e diz quem é', async () => {
  const resposta = await request(app)
    .get('/conta')
    .set('Authorization', await bearer('CUSTOMER'));
  expect(resposta.status).toBe(200);
  expect(resposta.body).toEqual({ id: ID, role: 'CUSTOMER' });
});

it('aceita "bearer" em minúsculas, como manda o padrão HTTP', async () => {
  const cabecalho = (await bearer('CUSTOMER')).replace('Bearer', 'bearer');
  const resposta = await request(app).get('/conta').set('Authorization', cabecalho);
  expect(resposta.status).toBe(200);
});

it.each([undefined, 'Bearer', 'Bearer abc', 'Basic YW5hOjEyMw=='])(
  'responde 401 para quem não se identificou direito (%s)',
  async (cabecalho) => {
    const chamada = request(app).get('/conta');
    if (cabecalho) chamada.set('Authorization', cabecalho);
    const resposta = await chamada;
    expect(resposta.status).toBe(401);
    expect(resposta.body.error.code).toBe('UNAUTHENTICATED');
  },
);

it('responde 403 para quem se identificou, mas tem outro papel', async () => {
  const resposta = await request(app)
    .get('/loja')
    .set('Authorization', await bearer('CUSTOMER'));
  expect(resposta.status).toBe(403);
  expect(resposta.body.error.code).toBe('FORBIDDEN');
});

it('aceita qualquer um dos papéis da lista', async () => {
  for (const role of ['STORE_OWNER', 'ADMIN'] as const) {
    const resposta = await request(app)
      .get('/loja')
      .set('Authorization', await bearer(role));
    expect(resposta.status).toBe(200);
  }
});

it('confere quem é antes de conferir o papel', async () => {
  const resposta = await request(app).get('/loja');
  expect(resposta.status).toBe(401);
});
