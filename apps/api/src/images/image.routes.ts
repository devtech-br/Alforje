import { Router } from 'express';
import { AppError } from '../errors/app-error.ts';
import type { ImageStorage } from './image-storage.ts';

/** As imagens das lojas e dos itens. Ver não exige login. */
export function imageRoutes(images: ImageStorage) {
  const router = Router();

  router.get('/images/:name', async (req, res) => {
    const image = await images.read(req.params.name);
    if (!image) throw new AppError(404, 'NOT_FOUND', 'Imagem não encontrada.');
    // Uma imagem nova ganha sempre um nome novo. Por isso, o navegador pode guardar esta por
    // um ano sem perguntar de novo.
    res.set('Cache-Control', 'public, max-age=31536000, immutable').type('webp').send(image);
  });

  return router;
}
