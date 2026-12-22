import type { Logger } from 'pino';
import { createApp } from '../src/app.ts';
import { createPool } from '../src/db/pool.ts';
import { createPrisma, type PrismaClient } from '../src/db/prisma.ts';
import { createLogger } from '../src/logging/logger.ts';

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
    jwtSecret: 'segredo-usado-so-nos-testes-da-api',
    secureCookie,
  });
}
