import { z } from 'zod';
import type { RouteDoc } from '../docs/route-doc.ts';
import { Role } from '../generated/prisma/enums.ts';
import { loginSchema, registerSchema } from './auth.schemas.ts';

const user = z
  .strictObject({ id: z.uuid(), name: z.string(), email: z.email(), role: z.enum(Role) })
  .meta({ id: 'User' });

const session = z
  .strictObject({
    accessToken: z.string().meta({
      description: 'Vale 15 minutos. Vai no cabeçalho `Authorization: Bearer <token>`.',
    }),
    user,
  })
  .meta({ id: 'Session' });

const tag = 'Conta';

export const authDocs: RouteDoc[] = [
  {
    method: 'post',
    path: '/auth/register',
    tag,
    summary: 'Cria uma conta de cliente e já entra nela',
    body: {
      schema: registerSchema,
      example: { name: 'Ana Souza', email: 'ana@example.com', password: 'segredo123' },
    },
    success: {
      201: { description: 'Conta criada. O cookie da sessão vai junto.', body: session },
    },
    errors: { 409: ['EMAIL_ALREADY_USED'], 429: ['TOO_MANY_REQUESTS'] },
  },
  {
    method: 'post',
    path: '/auth/login',
    tag,
    summary: 'Entra na conta',
    body: {
      schema: loginSchema,
      example: { email: 'cliente01@example.com', password: 'alforje123' },
    },
    success: { 200: { description: 'O cookie da sessão vai junto.', body: session } },
    errors: {
      401: ['INVALID_CREDENTIALS'],
      403: ['ACCOUNT_BLOCKED'],
      429: ['TOO_MANY_REQUESTS'],
    },
  },
  {
    method: 'post',
    path: '/auth/refresh',
    tag,
    summary: 'Troca o cookie da sessão e entrega outro token de acesso',
    description: 'Usa o cookie `refresh_token`, que o navegador manda sozinho.',
    success: { 200: { description: 'Sessão renovada.', body: session } },
    errors: { 401: ['SESSION_EXPIRED'], 403: ['ACCOUNT_BLOCKED'] },
  },
  {
    method: 'post',
    path: '/auth/logout',
    tag,
    summary: 'Encerra a sessão deste aparelho',
    success: { 204: { description: 'Sessão encerrada, ou já não havia uma.' } },
  },
  {
    method: 'get',
    path: '/me',
    tag,
    summary: 'Mostra os dados de quem está na conta',
    access: 'LOGGED_IN',
    success: { 200: { description: 'Os seus dados.', body: z.strictObject({ user }) } },
    errors: { 403: ['ACCOUNT_BLOCKED'] },
  },
];
