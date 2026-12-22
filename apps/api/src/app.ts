import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import type { Logger } from 'pino';
import { addressRoutes } from './addresses/address.routes.ts';
import { adminRoutes } from './admin/admin.routes.ts';
import { authRoutes } from './auth/auth.routes.ts';
import { cartRoutes } from './cart/cart.routes.ts';
import type { PrismaClient } from './db/prisma.ts';
import { deliveryRoutes } from './deliveries/delivery.routes.ts';
import { districtRoutes } from './districts/district.routes.ts';
import { docsRoutes } from './docs/docs.routes.ts';
import { errorHandler, notFoundHandler } from './errors/error-handler.ts';
import { healthRoutes } from './health/health.routes.ts';
import { imageRoutes } from './images/image.routes.ts';
import type { ImageStorage } from './images/image-storage.ts';
import { requestLogger } from './logging/request-logger.ts';
import type { Mailer } from './mail/mailer.ts';
import { menuRoutes } from './menu/menu.routes.ts';
import { orderRoutes } from './orders/order.routes.ts';
import { storeOrderRoutes } from './orders/store-order.routes.ts';
import { passwordResetRoutes } from './password-reset/password-reset.routes.ts';
import { paymentRoutes } from './payments/payment.routes.ts';
import { reviewRoutes } from './reviews/review.routes.ts';
import { accountLimits, DEFAULT_LIMITS, type Limits } from './security/rate-limit.ts';
import { myStoreRoutes } from './stores/my-store.routes.ts';
import { storeRoutes } from './stores/store.routes.ts';

type AppDependencies = {
  checkDatabase: () => Promise<boolean>;
  /** Onde ficam os logos das lojas e as fotos dos itens. */
  images: ImageStorage;
  logger: Logger;
  /** Quem manda os e-mails. null desliga o "esqueci a senha". */
  mailer: Mailer | null;
  prisma: PrismaClient;
  /** Assina os tokens de acesso. Quem tiver este texto consegue se passar por qualquer um. */
  jwtSecret: string;
  /** Se o cookie da sessão só pode viajar por HTTPS. */
  secureCookie: boolean;
  /** O endereço do site, para os links dos e-mails: "http://localhost:5173". */
  siteUrl: string;
  /** O cabeçalho em que a hospedagem manda o IP de quem acessa. Vazio: usa o da conexão. */
  clientIpHeader: string;
  /** Quantas tentativas cada IP tem nas rotas de conta. */
  limits?: Limits;
};

/**
 * Monta a API, sem ligar o servidor. Quem liga é o server.ts.
 * Com essa separação, os testes usam a API inteira sem ocupar uma porta fixa.
 *
 * A ordem importa: cada requisição passa pelos itens abaixo de cima para baixo.
 */
export function createApp({
  checkDatabase,
  images,
  logger,
  mailer,
  prisma,
  jwtSecret,
  secureCookie,
  siteUrl,
  clientIpHeader,
  limits = DEFAULT_LIMITS,
}: AppDependencies) {
  const app = express();

  app.use(requestLogger(logger));
  app.use(
    // Cabeçalhos de segurança. Um deles faz o navegador trocar http por https, e isso só
    // serve num site que tem https: no seu computador, a página /docs não abriria no Safari.
    helmet({
      contentSecurityPolicy: {
        directives: { upgradeInsecureRequests: secureCookie ? [] : null },
      },
    }),
  );
  // CORS: de todos os sites da internet, só o nosso pode ler as respostas pelo navegador.
  app.use(
    cors({
      origin: siteUrl,
      credentials: true, // deixa o cookie da sessão ir junto
      exposedHeaders: ['X-Request-Id', 'Retry-After'],
    }),
  );
  // Antes de ler o corpo: quem passou do limite gasta o mínimo da API.
  app.use('/api/v1', accountLimits(limits, clientIpHeader));
  app.use(express.json()); // lê o corpo em JSON (até 100 kB)

  app.use(healthRoutes(checkDatabase));
  app.use(docsRoutes());
  app.use('/api/v1', authRoutes({ prisma, jwtSecret, secureCookie }));
  app.use('/api/v1', passwordResetRoutes({ prisma, mailer, siteUrl }));
  app.use('/api/v1', districtRoutes(prisma));
  app.use('/api/v1', addressRoutes({ prisma, jwtSecret }));
  app.use('/api/v1', storeRoutes({ prisma, jwtSecret }));
  app.use('/api/v1', myStoreRoutes({ prisma, jwtSecret, images }));
  app.use('/api/v1', menuRoutes({ prisma, jwtSecret, images }));
  app.use('/api/v1', imageRoutes(images));
  app.use('/api/v1', cartRoutes({ prisma, jwtSecret }));
  app.use('/api/v1', orderRoutes({ prisma, jwtSecret }));
  app.use('/api/v1', paymentRoutes({ prisma, jwtSecret }));
  app.use('/api/v1', storeOrderRoutes({ prisma, jwtSecret }));
  app.use('/api/v1', deliveryRoutes({ prisma, jwtSecret }));
  app.use('/api/v1', reviewRoutes({ prisma, jwtSecret }));
  app.use('/api/v1', adminRoutes({ prisma, jwtSecret }));

  // Sempre por último: rota que não existe e tratamento de erros.
  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
