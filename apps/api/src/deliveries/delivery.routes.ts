import { Router } from 'express';
import { currentUser, requireAuth, requireRole } from '../access/guards.ts';
import type { PrismaClient } from '../db/prisma.ts';
import { parseBody } from '../validation/parse-body.ts';
import { availabilitySchema } from './delivery.schemas.ts';
import {
  acceptDelivery,
  advanceDelivery,
  finishDelivery,
  getCourierBoard,
  pickUpDelivery,
  setAvailability,
} from './delivery.service.ts';

type DeliveryDependencies = { prisma: PrismaClient; jwtSecret: string };

/** A área do entregador. */
export function deliveryRoutes({ prisma, jwtSecret }: DeliveryDependencies) {
  const router = Router();
  router.use('/courier', requireAuth(jwtSecret), requireRole('COURIER'));

  router.put('/courier/availability', async (req, res) => {
    const { isAvailable } = parseBody(availabilitySchema, req);
    res.json(await setAvailability(prisma, currentUser(res).id, isAvailable));
  });

  router.get('/courier/available-orders', async (_req, res) => {
    res.json(await getCourierBoard(prisma, currentUser(res).id));
  });

  router.post('/courier/deliveries/:orderId/accept', async (req, res) => {
    const { id } = currentUser(res);
    res.json({ delivery: await acceptDelivery(prisma, id, req.params.orderId) });
  });

  router.post('/courier/deliveries/:orderId/picked-up', async (req, res) => {
    const { id } = currentUser(res);
    res.json({ delivery: await pickUpDelivery(prisma, id, req.params.orderId) });
  });

  router.post('/courier/deliveries/:orderId/advance', async (req, res) => {
    const { id } = currentUser(res);
    res.json({ delivery: await advanceDelivery(prisma, id, req.params.orderId) });
  });

  router.post('/courier/deliveries/:orderId/delivered', async (req, res) => {
    const { id } = currentUser(res);
    res.json({ delivery: await finishDelivery(prisma, id, req.params.orderId) });
  });

  return router;
}
