import { Router } from 'express';
import { currentUser, requireAuth, requireRole } from '../access/guards.ts';
import type { PrismaClient } from '../db/prisma.ts';
import { pageSchema } from '../validation/page.ts';
import { parseBody, parseQuery } from '../validation/parse-body.ts';
import { reviewSchema } from './review.schemas.ts';
import { createReview, listReviews } from './review.service.ts';

type ReviewDependencies = { prisma: PrismaClient; jwtSecret: string };

/** As avaliações: quem fez o pedido escreve, e qualquer pessoa lê. */
export function reviewRoutes({ prisma, jwtSecret }: ReviewDependencies) {
  const router = Router();

  router.post(
    '/orders/:id/review',
    requireAuth(jwtSecret),
    requireRole('CUSTOMER'),
    async (req, res) => {
      const input = parseBody(reviewSchema, req);
      const orderId = String(req.params['id']);
      const review = await createReview(prisma, currentUser(res).id, orderId, input);
      res.status(201).json({ review });
    },
  );

  router.get('/stores/:slug/reviews', async (req, res) => {
    res.json(await listReviews(prisma, req.params.slug, parseQuery(pageSchema, req)));
  });

  return router;
}
