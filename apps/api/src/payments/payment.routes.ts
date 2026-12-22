import { Router } from 'express';
import { currentUser, requireAuth, requireRole } from '../access/guards.ts';
import type { PrismaClient } from '../db/prisma.ts';
import { parseBody } from '../validation/parse-body.ts';
import { paymentSchema, readIdempotencyKey } from './payment.schemas.ts';
import { payOrder } from './payment.service.ts';

type PaymentDependencies = { prisma: PrismaClient; jwtSecret: string };

/** O pagamento simulado de um pedido de quem está na conta. */
export function paymentRoutes({ prisma, jwtSecret }: PaymentDependencies) {
  const router = Router();

  router.post(
    '/orders/:id/payments',
    requireAuth(jwtSecret),
    requireRole('CUSTOMER'),
    async (req, res) => {
      const { scenario } = parseBody(paymentSchema, req);
      const { payment, isNew } = await payOrder(prisma, {
        customerId: currentUser(res).id,
        orderId: String(req.params['id']),
        scenario,
        idempotencyKey: readIdempotencyKey(req),
      });
      // Uma recusa também é 201: a tentativa foi criada, e o resultado dela está no status.
      res.status(isNew ? 201 : 200).json({ payment });
    },
  );

  return router;
}
