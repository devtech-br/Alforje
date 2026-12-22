import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createTestApp } from '../test/app.ts';

describe('GET /health', () => {
  it('responde 200 quando o banco está de pé', async () => {
    const resposta = await request(createTestApp()).get('/health');
    expect(resposta.status).toBe(200);
    expect(resposta.body).toEqual({ status: 'ok', database: 'up' });
  });

  it('responde 503 quando o banco caiu', async () => {
    const resposta = await request(createTestApp({ checkDatabase: async () => false })).get(
      '/health',
    );
    expect(resposta.status).toBe(503);
    expect(resposta.body).toEqual({ status: 'error', database: 'down' });
  });
});

describe('formato único de erro', () => {
  it('responde 404 quando a rota não existe', async () => {
    const resposta = await request(createTestApp()).get('/nao-existe');
    expect(resposta.status).toBe(404);
    expect(resposta.body).toEqual({
      error: { code: 'NOT_FOUND', message: 'Rota não encontrada.', details: [] },
    });
  });

  it('responde 400 quando o corpo não é um JSON válido', async () => {
    const resposta = await request(createTestApp())
      .post('/health')
      .set('Content-Type', 'application/json')
      .send('{ "nome": ');
    expect(resposta.status).toBe(400);
    expect(resposta.body.error.code).toBe('INVALID_JSON');
  });

  it('responde 413 quando o corpo é grande demais', async () => {
    const resposta = await request(createTestApp())
      .post('/health')
      .send({ texto: 'a'.repeat(200_000) });
    expect(resposta.status).toBe(413);
    expect(resposta.body.error.code).toBe('PAYLOAD_TOO_LARGE');
  });

  it('esconde os detalhes de um erro inesperado', async () => {
    const app = createTestApp({
      checkDatabase: async () => {
        throw new Error('senha do banco: 1234');
      },
    });
    const resposta = await request(app).get('/health');
    expect(resposta.status).toBe(500);
    expect(resposta.body.error.code).toBe('INTERNAL_ERROR');
    expect(resposta.text).not.toContain('1234');
  });
});

describe('cabeçalhos', () => {
  it('não conta que a API usa Express', async () => {
    const resposta = await request(createTestApp()).get('/health');
    expect(resposta.headers).not.toHaveProperty('x-powered-by');
  });

  it('impede o navegador de adivinhar o tipo do conteúdo', async () => {
    const resposta = await request(createTestApp()).get('/health');
    expect(resposta.headers['x-content-type-options']).toBe('nosniff');
  });

  it('dá um id diferente para cada requisição', async () => {
    const app = createTestApp();
    const primeira = await request(app).get('/health');
    const segunda = await request(app).get('/health');
    expect(primeira.headers['x-request-id']).toMatch(/^[0-9a-f-]{36}$/);
    expect(segunda.headers['x-request-id']).not.toBe(primeira.headers['x-request-id']);
  });
});

describe('CORS: que outros sites podem ler a API', () => {
  const app = createTestApp({ siteUrl: 'https://site.example' });
  const from = (origin: string) => request(app).get('/health').set('Origin', origin);

  it('só libera o endereço do site', async () => {
    const doSite = await from('https://site.example');
    expect(doSite.headers['access-control-allow-origin']).toBe('https://site.example');
    expect(doSite.headers['access-control-allow-credentials']).toBe('true');
    // Para os outros, a resposta continua dizendo o único permitido, e o navegador barra.
    const deOutro = await from('https://outro.example');
    expect(deOutro.headers['access-control-allow-origin']).toBe('https://site.example');
  });

  it('responde à pergunta que o navegador faz antes de mandar', async () => {
    const resposta = await request(app)
      .options('/api/v1/orders')
      .set('Origin', 'https://site.example')
      .set('Access-Control-Request-Method', 'POST')
      .set('Access-Control-Request-Headers', 'authorization,idempotency-key');
    expect(resposta.status).toBe(204);
    expect(resposta.headers['access-control-allow-headers']).toBe('authorization,idempotency-key');
  });
});

it('só manda o navegador trocar http por https quando o site usa https', async () => {
  const policy = async (secureCookie: boolean) =>
    (await request(createTestApp({ secureCookie })).get('/health')).headers[
      'content-security-policy'
    ];
  expect(await policy(true)).toContain('upgrade-insecure-requests');
  expect(await policy(false)).not.toContain('upgrade-insecure-requests');
  expect(await policy(false)).toContain("default-src 'self'");
});
