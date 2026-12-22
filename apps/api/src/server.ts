// A API do Alforje começa aqui: lê a configuração, prepara o banco e liga o servidor.
import { createApp } from './app.ts';
import { readEnv } from './config/env.ts';
import { checkDatabase, createPool } from './db/pool.ts';
import { createPrisma } from './db/prisma.ts';
import { createDiskStorage } from './images/image-storage.ts';
import { createLogger } from './logging/logger.ts';
import { createSmtpMailer } from './mail/mailer.ts';

const env = readEnv(process.env);
const logger = createLogger(env.LOG_LEVEL);
const pool = createPool(env.DATABASE_URL, logger);
const app = createApp({
  checkDatabase: () => checkDatabase(pool, logger),
  images: createDiskStorage(env.UPLOAD_DIR, logger),
  logger,
  mailer: env.SMTP_HOST ? createSmtpMailer({ host: env.SMTP_HOST, port: env.SMTP_PORT }) : null,
  prisma: createPrisma(pool),
  jwtSecret: env.JWT_SECRET,
  secureCookie: env.COOKIE_SECURE,
  siteUrl: env.SITE_URL,
  clientIpHeader: env.CLIENT_IP_HEADER,
});

const server = app.listen(env.PORT, env.HOST, (erro) => {
  if (erro) {
    logger.fatal({ err: erro }, 'a API não conseguiu ligar');
    process.exit(1);
  }
  logger.info(`API no ar em http://${env.HOST}:${env.PORT}`);
});

// SIGINT é o Ctrl+C; SIGTERM é o pedido de parada do Docker e da hospedagem.
// A API para de aceitar requisições, termina as que já começaram e só então fecha o banco.
for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, () => {
    logger.info('desligando a API');
    server.close(() => void pool.end());
  });
}
