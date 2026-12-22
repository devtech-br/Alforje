// Os "porteiros" das rotas. Eles rodam antes da rota e decidem se ela pode continuar:
//   router.get('/loja', requireAuth(segredo), requireRole('STORE_OWNER'), ...)
//
// 401 = "não sei quem é você". 403 = "sei quem é você, e você não pode".
import type { RequestHandler, Response } from 'express';
import { AppError } from '../errors/app-error.ts';
import type { Role } from '../generated/prisma/client.ts';
import { verifyAccessToken, type AuthenticatedUser } from './access-token.ts';

export const unauthenticated = () =>
  new AppError(401, 'UNAUTHENTICATED', 'Entre na sua conta para continuar.');

/** Só deixa passar quem mandou um token válido em "Authorization: Bearer <token>". */
export function requireAuth(jwtSecret: string): RequestHandler {
  return async (req, res, next) => {
    const token = /^Bearer (.+)$/i.exec(req.get('Authorization') ?? '')?.[1];
    const user = token ? await verifyAccessToken(token, jwtSecret) : null;
    if (!user) throw unauthenticated();
    // O res.locals é o lugar do Express para passar dados de um passo para o outro.
    res.locals['user'] = user;
    next();
  };
}

/** Só deixa passar quem tem um destes papéis. Use sempre depois do requireAuth. */
export function requireRole(...roles: Role[]): RequestHandler {
  return (_req, res, next) => {
    if (!roles.includes(currentUser(res).role)) {
      throw new AppError(403, 'FORBIDDEN', 'A sua conta não pode fazer isto.');
    }
    next();
  };
}

/** Quem está fazendo a requisição. Só existe depois do requireAuth. */
export function currentUser(res: Response): AuthenticatedUser {
  const user = res.locals['user'] as AuthenticatedUser | undefined;
  if (!user) throw new Error('currentUser foi usado numa rota sem o requireAuth.');
  return user;
}
