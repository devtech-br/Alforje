import express from 'express';
import helmet from 'helmet';
import type { Logger } from 'pino';
import { errorHandler, notFoundHandler } from './errors/error-handler.ts';
import { healthRoutes } from './health/health.routes.ts';
import { requestLogger } from './logging/request-logger.ts';

type AppDependencies = {
  checkDatabase: () => Promise<boolean>;
  logger: Logger;
};

/**
 * Monta a API, sem ligar o servidor. Quem liga é o server.ts.
 * Com essa separação, os testes usam a API inteira sem ocupar uma porta fixa.
 *
 * A ordem importa: cada requisição passa pelos itens abaixo de cima para baixo.
 */
export function createApp({ checkDatabase, logger }: AppDependencies) {
  const app = express();

  app.use(requestLogger(logger));
  app.use(helmet()); // cabeçalhos de segurança
  app.use(express.json()); // lê o corpo em JSON (até 100 kB)

  app.use(healthRoutes(checkDatabase));

  // Sempre por último: rota que não existe e tratamento de erros.
  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
