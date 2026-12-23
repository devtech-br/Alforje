import cookieParser from 'cookie-parser';
import { Router, type CookieOptions, type Request, type Response } from 'express';
import { signAccessToken } from '../access/access-token.ts';
import { currentUser, requireAuth, unauthenticated } from '../access/guards.ts';
import type { PrismaClient } from '../db/prisma.ts';
import type { User } from '../generated/prisma/client.ts';
import { parseBody } from '../validation/parse-body.ts';
import { loginSchema, registerSchema } from './auth.schemas.ts';
import {
  assertNotBlocked,
  checkCredentials,
  registerCustomer,
  toPublicUser,
} from './auth.service.ts';
import {
  createSession,
  endSession,
  openSession,
  renewSession,
  SESSION_DURATION_MS,
} from './sessions.ts';

const COOKIE_NAME = 'refresh_token';

type AuthDependencies = {
  prisma: PrismaClient;
  jwtSecret: string;
  secureCookie: boolean;
};

/**
 * Conta e sessão. Quem entra recebe duas coisas:
 *   - o token de acesso, no corpo da resposta: vale 15 minutos e vai em cada requisição;
 *   - o refresh token, num cookie: vale 7 dias e só serve para pedir outro token de acesso.
 */
export function authRoutes({ prisma, jwtSecret, secureCookie }: AuthDependencies) {
  const router = Router();
  router.use('/auth', cookieParser());

  const cookieOptions: CookieOptions = {
    httpOnly: true, // o JavaScript da página não consegue ler
    secure: secureCookie, // só viaja por HTTPS
    sameSite: 'strict', // o navegador não manda se o pedido partir de outro site
    path: '/api/v1/auth', // só vai para estas rotas, e não para a API inteira
  };

  async function sendSession(res: Response, user: User, refreshToken: string) {
    res.cookie(COOKIE_NAME, refreshToken, { ...cookieOptions, maxAge: SESSION_DURATION_MS });
    res.set('Cache-Control', 'no-store'); // ninguém no caminho pode guardar uma cópia
    res.json({ accessToken: await signAccessToken(user, jwtSecret), user: toPublicUser(user) });
  }

  router.post('/auth/register', async (req, res) => {
    const user = await registerCustomer(prisma, parseBody(registerSchema, req));
    const { token } = await createSession(prisma, user.id);
    await sendSession(res.status(201), user, token);
  });

  router.post('/auth/login', async (req, res) => {
    const checked = await checkCredentials(prisma, parseBody(loginSchema, req));
    const { user, token } = await openSession(prisma, checked);
    await sendSession(res, user, token);
  });

  router.post('/auth/refresh', async (req, res) => {
    const { token, user } = await renewSession(prisma, readRefreshToken(req));
    await sendSession(res, user, token);
  });

  router.post('/auth/logout', async (req, res) => {
    await endSession(prisma, readRefreshToken(req));
    res.clearCookie(COOKIE_NAME, cookieOptions);
    res.status(204).end();
  });

  router.get('/me', requireAuth(jwtSecret), async (_req, res) => {
    const user = await prisma.user.findUnique({ where: { id: currentUser(res).id } });
    if (!user) throw unauthenticated(); // a conta foi apagada depois que o token saiu
    assertNotBlocked(user);
    res.json({ user: toPublicUser(user) });
  });

  return router;
}

/** Sem cookie, devolve um texto vazio, que não é o token de nenhuma sessão. */
function readRefreshToken(req: Request): string {
  const value: unknown = req.cookies[COOKIE_NAME];
  return typeof value === 'string' ? value : '';
}
