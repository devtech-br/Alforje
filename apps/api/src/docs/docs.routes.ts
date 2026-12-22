import { Router } from 'express';
import { serve, setup } from 'swagger-ui-express';
import { createOpenApiDocument } from './openapi.ts';

/** A documentação: a página em /docs e o documento, para outras ferramentas, ao lado. */
export function docsRoutes() {
  const router = Router();
  // Montado uma vez só, quando a API liga: ele não muda enquanto ela roda.
  const document = createOpenApiDocument();

  // Antes da página: ela atende tudo o que começa com /docs.
  router.get('/docs/openapi.json', (_req, res) => {
    res.json(document);
  });
  router.use('/docs', serve, setup(document, { customSiteTitle: 'API do Alforje' }));

  return router;
}
