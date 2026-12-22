import { Router } from 'express';
import { currentUser, requireAuth, requireRole } from '../access/guards.ts';
import type { PrismaClient } from '../db/prisma.ts';
import { pageSchema } from '../validation/page.ts';
import { parseBody, parseQuery } from '../validation/parse-body.ts';
import { newOrderSchema } from './order.schemas.ts';
import { cancelOrder, createOrder, getOrder, listOrders } from './order.service.ts';

type OrderDependencies = { prisma: PrismaClient; jwtSecret: string };

/** Os pedidos de quem está na conta. Só clientes têm. */
export function orderRoutes({ prisma, jwtSecret }: OrderDependencies) {
  const router = Router();
  router.use('/orders', requireAuth(jwtSecret), requireRole('CUSTOMER'));

  router.post('/orders', async (req, res) => {
    const { addressId } = parseBody(newOrderSchema, req);
    res.status(201).json({ order: await createOrder(prisma, currentUser(res).id, addressId) });
  });

  router.get('/orders', async (req, res) => {
    const input = parseQuery(pageSchema, req);
    res.json(await listOrders(prisma, currentUser(res).id, input));
  });

  router.get('/orders/:id', async (req, res) => {
    res.json({ order: await getOrder(prisma, currentUser(res).id, req.params.id) });
  });

  router.post('/orders/:id/cancel', async (req, res) => {
    res.json({ order: await cancelOrder(prisma, currentUser(res).id, req.params.id) });
  });

  return router;
}
