import type { Logger } from 'pino';
import { signAccessToken, type AuthenticatedUser } from '../src/access/access-token.ts';
import { createApp } from '../src/app.ts';
import { createPool } from '../src/db/pool.ts';
import { createPrisma, type PrismaClient } from '../src/db/prisma.ts';
import { createDiskStorage, type ImageStorage } from '../src/images/image-storage.ts';
import { createLogger } from '../src/logging/logger.ts';
import type { Mailer } from '../src/mail/mailer.ts';
import type { Limits } from '../src/security/rate-limit.ts';
import { checkingDocs } from './check-docs.ts';

const JWT_SECRET = 'segredo-usado-so-nos-testes-da-api';

type TestAppOptions = {
  checkDatabase?: () => Promise<boolean>;
  clientIpHeader?: string;
  images?: ImageStorage;
  limits?: Limits;
  logger?: Logger;
  mailer?: Mailer | null;
  prisma?: PrismaClient;
  secureCookie?: boolean;
  siteUrl?: string;
};

/** A API inteira, para os testes, já conferindo cada resposta com a documentação. */
export const createTestApp = (options: TestAppOptions = {}) =>
  checkingDocs(createTestExpressApp(options));

/**
 * A API sem a conferência. Quem precisa do banco passa o prisma do openTestDatabase.
 * Sem ele, a API funciona, mas toda rota que consulta o banco falha.
 */
export function createTestExpressApp({
  checkDatabase = async () => true,
  logger = createLogger('silent'),
  // Uma pasta que não existe: ler dá "não encontrado". Quem envia imagens passa a sua.
  images = createDiskStorage('/pasta-que-nao-existe', logger),
  prisma = createPrisma(createPool('postgresql://ninguem:nada@127.0.0.1:1/nada', logger)),
  secureCookie = true,
  // Um correio que aceita tudo e não entrega nada.
  mailer = { send: async () => {} },
  siteUrl = 'http://localhost:5173',
  clientIpHeader = '',
  // Sem limite na prática: os testes fazem centenas de logins do mesmo endereço.
  limits = { loginFailures: 1_000_000, accountRequests: 1_000_000 },
}: TestAppOptions = {}) {
  return createApp({
    checkDatabase,
    images,
    logger,
    mailer,
    prisma,
    jwtSecret: JWT_SECRET,
    secureCookie,
    siteUrl,
    clientIpHeader,
    limits,
  });
}

/** O token de acesso de uma pessoa, sem passar pelo login: request(app).get(url).auth(token, { type: 'bearer' }). */
export const tokenFor = ({ id, role }: AuthenticatedUser) =>
  signAccessToken({ id, role }, JWT_SECRET);
