import { Router } from 'express';

/** GET /health: diz se a API e o banco estão de pé. Quem publica o app usa para vigiar. */
export function healthRoutes(checkDatabase: () => Promise<boolean>) {
  const router = Router();

  router.get('/health', async (_req, res) => {
    if (await checkDatabase()) {
      res.json({ status: 'ok', database: 'up' });
    } else {
      // 503 = "serviço indisponível": a API responde, mas sem o banco não consegue trabalhar.
      res.status(503).json({ status: 'error', database: 'down' });
    }
  });

  return router;
}
