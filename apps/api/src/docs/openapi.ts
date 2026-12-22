// Transforma as descrições das rotas num documento OpenAPI, o formato mais usado para
// descrever APIs REST. A página /docs, o Postman e outras ferramentas leem esse documento.
import { OpenApiGeneratorV31, OpenAPIRegistry } from '@asteasolutions/zod-to-openapi';
import { z } from 'zod';
import { allDocs } from './all-docs.ts';
import { errorBody } from './common-schemas.ts';
import { errorCodesOf, type RouteDoc, type SuccessDoc } from './route-doc.ts';

const API_PREFIX = '/api/v1';
const BEARER = 'token';

const INFO = {
  title: 'API do Alforje',
  version: '1.0.0',
  description: [
    'App de delivery fictício do canal DEV & TECH, para aprender na prática. Nenhuma loja, pessoa ou pagamento é real.',
    'Para usar as rotas com cadeado, chame `POST /api/v1/auth/login`, copie o `accessToken` da resposta e cole no botão **Authorize**.',
    'Todos os erros saem no formato `Error`. Além dos que aparecem em cada rota, qualquer uma pode responder `INVALID_JSON` (400), `BAD_REQUEST` (400), `PAYLOAD_TOO_LARGE` (413) e `INTERNAL_ERROR` (500).',
  ].join('\n\n'),
};

/** O caminho completo da rota. A /health é a única que fica fora do /api/v1. */
export const fullPath = ({ path }: RouteDoc) =>
  path === '/health' ? path : `${API_PREFIX}${path}`;

export function createOpenApiDocument() {
  const registry = new OpenAPIRegistry();
  registry.registerComponent('securitySchemes', BEARER, {
    type: 'http',
    scheme: 'bearer',
    bearerFormat: 'JWT',
  });
  for (const route of allDocs) registerRoute(registry, route);
  return new OpenApiGeneratorV31(registry.definitions).generateDocument({
    openapi: '3.1.0',
    info: INFO,
    servers: [{ url: '/' }],
    tags: [...new Set(allDocs.map(({ tag }) => tag))].map((name) => ({ name })),
  });
}

function registerRoute(registry: OpenAPIRegistry, route: RouteDoc): void {
  const { method, tag, summary, description, query, headers } = route;
  registry.registerPath({
    method,
    path: fullPath(route),
    tags: [tag],
    summary,
    description,
    security: toSecurity(route.access),
    request: {
      params: pathParams(route.path),
      query,
      headers,
      ...(route.body && { body: { required: true, content: toRequestContent(route.body) } }),
    },
    responses: { ...successResponses(route), ...errorResponses(route) },
  });
}

function toSecurity(access: RouteDoc['access']): Record<string, string[]>[] {
  if (!access) return [];
  // Uma lista com {} quer dizer "sem nada também serve".
  return access === 'OPTIONAL' ? [{}, { [BEARER]: [] }] : [{ [BEARER]: [] }];
}

/** Os pedaços do caminho que mudam: "/orders/{id}" tem o "id". */
function pathParams(path: string) {
  const names = [...path.matchAll(/\{(\w+)\}/g)].map(([, name]) => name ?? '');
  if (names.length === 0) return undefined;
  return z.object(
    Object.fromEntries(names.map((name) => [name, /id$/i.test(name) ? z.uuid() : z.string()])),
  );
}

const imageFile = (type: string) => ({
  [type]: { schema: { type: 'string', format: 'binary' } as const },
});

function toRequestContent(body: NonNullable<RouteDoc['body']>) {
  if (body === 'image') {
    return { ...imageFile('image/png'), ...imageFile('image/jpeg'), ...imageFile('image/webp') };
  }
  return { 'application/json': { schema: body.schema, example: body.example } };
}

function successResponses({ success }: RouteDoc) {
  const toContent = ({ body }: SuccessDoc) =>
    body === 'image' ? imageFile('image/webp') : { 'application/json': { schema: body! } };
  return Object.fromEntries(
    Object.entries(success).map(([status, one]) => [
      status,
      { description: one.description, ...(one.body && { content: toContent(one) }) },
    ]),
  );
}

function errorResponses(route: RouteDoc) {
  return Object.fromEntries(
    Object.entries(errorCodesOf(route)).map(([status, codes]) => [
      status,
      {
        description: codes.map((code) => `\`${code}\``).join(' ou '),
        content: { 'application/json': { schema: errorBody } },
      },
    ]),
  );
}
