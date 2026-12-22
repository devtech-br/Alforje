// Como cada rota é descrita na documentação. Cada parte da API tem o seu arquivo .docs.ts, ao
// lado das rotas, com uma lista destas descrições. O openapi.ts junta todas.
import type { z } from 'zod';
import type { Role } from '../generated/prisma/enums.ts';

export type SuccessDoc = {
  description: string;
  /** O formato do corpo. Sem ele, a resposta vem sem corpo; 'image' é uma imagem WebP. */
  body?: z.ZodType | 'image';
};

export type RouteDoc = {
  method: 'get' | 'post' | 'put' | 'delete';
  /** O caminho sem o /api/v1. O que muda vai entre chaves: "/orders/{id}". */
  path: `/${string}`;
  /** O grupo em que a rota aparece na página. */
  tag: string;
  summary: string;
  description?: string;
  /**
   * Quem pode usar: um papel, 'LOGGED_IN' (qualquer conta) ou 'OPTIONAL' (dá para usar sem
   * login, mas o login libera mais). Sem este campo, a rota é aberta.
   */
  access?: Role | 'LOGGED_IN' | 'OPTIONAL';
  query?: z.ZodObject;
  headers?: z.ZodObject;
  /** O mesmo schema que a rota usa para conferir o corpo. 'image' é um arquivo de imagem. */
  body?: { schema: z.ZodType; example: object } | 'image';
  /** As respostas que deram certo, pelo status. */
  success: Record<number, SuccessDoc>;
  /** Os códigos de erro próprios da rota, pelo status. Os comuns entram sozinhos. */
  errors?: Record<number, string[]>;
};

/**
 * Todos os códigos de erro que a rota pode devolver, pelo status. Junta os dela com os que
 * vêm de quem pode usar (401 e 403) e dos campos conferidos (422).
 */
export function errorCodesOf(route: RouteDoc): Record<number, string[]> {
  const { access, body, query, headers, errors = {} } = route;
  const codes: Record<number, string[]> = {};
  const add = (status: number, code: string) => {
    codes[status] = [...new Set([...(codes[status] ?? []), code])];
  };
  if (access) add(401, 'UNAUTHENTICATED');
  if (access && access !== 'LOGGED_IN') add(403, 'FORBIDDEN');
  if (query || headers || (body && body !== 'image')) add(422, 'VALIDATION_ERROR');
  for (const [status, list] of Object.entries(errors)) {
    for (const code of list) add(Number(status), code);
  }
  return codes;
}
