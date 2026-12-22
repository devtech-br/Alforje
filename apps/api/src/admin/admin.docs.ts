import { z } from 'zod';
import type { RouteDoc } from '../docs/route-doc.ts';
import { Role, StoreStatus, UserStatus } from '../generated/prisma/enums.ts';

const storeBody = z.strictObject({
  store: z
    .strictObject({ id: z.uuid(), name: z.string(), slug: z.string(), status: z.enum(StoreStatus) })
    .meta({ id: 'ModeratedStore' }),
});

const userBody = z.strictObject({
  user: z
    .strictObject({
      id: z.uuid(),
      name: z.string(),
      email: z.email(),
      role: z.enum(Role),
      status: z.enum(UserStatus),
    })
    .meta({ id: 'ModeratedUser' }),
});

const common = { method: 'post', tag: 'Administração', access: 'ADMIN' } as const;
const errors = { 404: ['NOT_FOUND'], 409: ['INVALID_STATUS_TRANSITION'] };
const store = { ...common, errors, success: { 200: { description: 'A loja.', body: storeBody } } };
const user = { ...common, errors, success: { 200: { description: 'A pessoa.', body: userBody } } };

export const adminDocs: RouteDoc[] = [
  { ...store, path: '/admin/stores/{id}/approve', summary: 'Aprova uma loja: PENDENTE → ATIVA' },
  { ...store, path: '/admin/stores/{id}/block', summary: 'Bloqueia uma loja: ATIVA → BLOQUEADA' },
  {
    ...store,
    path: '/admin/stores/{id}/unblock',
    summary: 'Desbloqueia uma loja: BLOQUEADA → ATIVA',
  },
  {
    ...user,
    path: '/admin/users/{id}/block',
    summary: 'Bloqueia uma pessoa e encerra as sessões dela',
    errors: { 404: ['NOT_FOUND'], 409: ['INVALID_STATUS_TRANSITION', 'CANNOT_BLOCK_ADMIN'] },
  },
  { ...user, path: '/admin/users/{id}/unblock', summary: 'Desbloqueia uma pessoa' },
];
