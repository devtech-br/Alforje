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
    res.set('Cache-Control', 'public, max-age=31536000, immutable');
    // As imagens são públicas, e o site pode estar em outro endereço. Sem isto, o navegador
    // não as mostraria lá: o helmet só libera para o endereço da própria API.
    res.set('Cross-Origin-Resource-Policy', 'cross-origin');
    res.type('webp').send(image);
  });

  return router;
}
