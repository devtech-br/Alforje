import express from 'express';
import request from 'supertest';
import { expect, it } from 'vitest';
import { AppError } from './app-error.ts';
import { errorHandler } from './error-handler.ts';

function appQueFalhaCom(erro: unknown) {
  const app = express();
  app.get('/', () => {
    throw erro;
  });
  app.use(errorHandler);
  return app;
}

it('devolve o status, o código e os detalhes de um AppError', async () => {
  const detalhes = [{ field: 'email', message: 'E-mail inválido.' }];
  const erro = new AppError(422, 'VALIDATION_ERROR', 'Confira os campos.', detalhes);
  const resposta = await request(appQueFalhaCom(erro)).get('/');
  expect(resposta.status).toBe(422);
  expect(resposta.body).toEqual({
    error: { code: 'VALIDATION_ERROR', message: 'Confira os campos.', details: detalhes },
  });
});

it('mantém como erro do cliente um 4xx do próprio Express', async () => {
  // "%E0" sozinho não é um texto válido num endereço: o Express recusa antes de chegar à rota.
  const app = express();
  app.get('/lojas/:slug', (_req, res) => {
    res.json({});
  });
  app.use(errorHandler);
  const resposta = await request(app).get('/lojas/%E0');
  expect(resposta.status).toBe(400);
  expect(resposta.body.error.code).toBe('BAD_REQUEST');
});
