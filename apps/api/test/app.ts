import type { Logger } from 'pino';
import { signAccessToken, type AuthenticatedUser } from '../src/access/access-token.ts';
import { createApp } from '../src/app.ts';
import { createPool } from '../src/db/pool.ts';
import { createPrisma, type PrismaClient } from '../src/db/prisma.ts';
import { createLogger } from '../src/logging/logger.ts';

const JWT_SECRET = 'segredo-usado-so-nos-testes-da-api';

type TestAppOptions = {
  checkDatabase?: () => Promise<boolean>;
  logger?: Logger;
  prisma?: PrismaClient;
  secureCookie?: boolean;
};

/**
 * A API inteira, para os testes. Quem precisa do banco passa o prisma do openTestDatabase.
 * Sem ele, a API funciona, mas toda rota que consulta o banco falha.
 */
export function createTestApp({
  checkDatabase = async () => true,
  logger = createLogger('silent'),
  prisma = createPrisma(createPool('postgresql://ninguem:nada@127.0.0.1:1/nada', logger)),
  secureCookie = true,
}: TestAppOptions = {}) {
  return createApp({
    checkDatabase,
    logger,
    prisma,
    jwtSecret: JWT_SECRET,
    secureCookie,
  });
}

/** O token de acesso de uma pessoa, sem passar pelo login: request(app).get(url).auth(token, { type: 'bearer' }). */
export const tokenFor = ({ id, role }: AuthenticatedUser) =>
  signAccessToken({ id, role }, JWT_SECRET);
