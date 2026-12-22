import request from 'supertest';
import { expect, it } from 'vitest';
import { createTestApp } from '../../test/app.ts';
import { createLogger } from './logger.ts';

/** Um destino falso, que guarda as linhas do log em vez de escrever no terminal. */
function capturarLog() {
  const linhas: string[] = [];
  return { linhas, destino: { write: (linha: string) => void linhas.push(linha) } };
}

it('nunca escreve senha nem token', () => {
  const { linhas, destino } = capturarLog();
  const logger = createLogger('info', destino);
  logger.info({ password: 'segredo-1', user: { password: 'segredo-2', token: 'segredo-3' } });
  logger.info({ body: { refreshToken: 'segredo-4', accessToken: 'segredo-5' } });
  logger.info({ headers: { authorization: 'segredo-6', cookie: 'segredo-7' } });
  expect(linhas).toHaveLength(3);
  expect(linhas.join()).not.toContain('segredo');
});

it('registra a requisição com o mesmo id da resposta, sem token nem cookie', async () => {
  const { linhas, destino } = capturarLog();
  const app = createTestApp({
    checkDatabase: async () => true,
    logger: createLogger('info', destino),
  });
  const resposta = await request(app)
    .get('/health?token=segredo-3')
    .set('Authorization', 'Bearer segredo-1')
    .set('Cookie', 'refreshToken=segredo-2');
  expect(linhas).toHaveLength(1);
  const linha = JSON.parse(linhas[0] ?? '');
  expect(linha.req).toEqual({
    id: resposta.headers['x-request-id'],
    method: 'GET',
    url: '/health',
  });
  expect(linha.res).toEqual({ statusCode: 200 });
  expect(linhas[0]).not.toContain('segredo');
});

it('registra a causa de um erro inesperado', async () => {
  const { linhas, destino } = capturarLog();
  const app = createTestApp({
    checkDatabase: async () => {
      throw new Error('causa do problema');
    },
    logger: createLogger('info', destino),
  });
  await request(app).get('/health');
  expect(linhas.join()).toContain('causa do problema');
  // 50 é o nível "error" do pino: dá para filtrar só o que falhou.
  expect(JSON.parse(linhas[0] ?? '').level).toBe(50);
});
