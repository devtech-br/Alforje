import type { Router } from 'express';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createTestApp, createTestExpressApp } from '../../test/app.ts';
import { allDocs } from './all-docs.ts';
import { createOpenApiDocument, fullPath } from './openapi.ts';

/** "GET /orders/{id}" para cada rota que o Express conhece. */
function realRoutes(): string[] {
  const { stack } = createTestExpressApp().router as unknown as Router;
  const routes = stack
    .flatMap(({ handle }) => ('stack' in handle ? (handle as unknown as Router).stack : []))
    .flatMap(({ route }) => {
      if (!route || typeof route.path !== 'string') return []; // só um porteiro, não uma rota
      const path = route.path.replace(/:(\w+)/g, '{$1}');
      const methods = [...new Set(route.stack.map(({ method }) => method))];
      return methods.map((method) => `${method.toUpperCase()} ${path}`);
    })
    .filter((route) => route !== 'GET /docs/openapi.json');
  return [...new Set(routes)]; // as rotas com limite de tentativas aparecem duas vezes
}

it('descreve todas as rotas da API, e nenhuma que não existe', () => {
  const documented = allDocs.map(({ method, path }) => `${method.toUpperCase()} ${path}`);
  expect(documented.sort()).toEqual(realRoutes().sort());
});

it.each(allDocs.filter(({ body }) => body && body !== 'image'))(
  'o exemplo de $method $path é aceito pela própria rota',
  ({ body }) => {
    if (!body || body === 'image') throw new Error('sem corpo');
    const { schema, example } = body;
    const result = schema.safeParse(example);
    expect(result.error?.issues ?? []).toEqual([]);
    // Um campo com o nome errado seria descartado em silêncio.
    expect(Object.keys(result.data as object)).toEqual(
      expect.arrayContaining(Object.keys(example)),
    );
  },
);

describe('o documento OpenAPI', () => {
  const document = createOpenApiDocument();

  it('tem as regras dos campos, tiradas dos schemas da API', () => {
    expect(document.components?.schemas).toHaveProperty('Order');
    const { post } = document.paths?.['/api/v1/orders/{id}/review'] ?? {};
    expect(post).toMatchObject({
      security: [{ token: [] }],
      requestBody: {
        content: {
          'application/json': {
            schema: { properties: { storeRating: { type: 'integer', minimum: 1, maximum: 5 } } },
          },
        },
      },
    });
    expect(Object.keys(post?.responses ?? {})).toEqual(['201', '401', '403', '404', '409', '422']);
  });

  it('mostra a página como número, e não como texto', () => {
    const { get } = document.paths?.['/api/v1/stores'] ?? {};
    expect(get?.parameters).toContainEqual(
      expect.objectContaining({
        name: 'pageSize',
        in: 'query',
        required: false,
        schema: { type: 'integer', minimum: 1, maximum: 50, default: 20 },
      }),
    );
  });

  it('tem cada caminho uma vez só', () => {
    const keys = allDocs.map((route) => `${route.method} ${fullPath(route)}`);
    expect(new Set(keys).size).toBe(keys.length);
  });
});

describe('GET /docs', () => {
  it('abre a página no navegador', async () => {
    const resposta = await request(createTestApp()).get('/docs/');
    expect(resposta.status).toBe(200);
    expect(resposta.text).toContain('API do Alforje');
  });

  it('entrega o documento em JSON', async () => {
    const resposta = await request(createTestApp()).get('/docs/openapi.json');
    expect(resposta.status).toBe(200);
    expect(resposta.body).toMatchObject({ openapi: '3.1.0', info: { title: 'API do Alforje' } });
  });
});
