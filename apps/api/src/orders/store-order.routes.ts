import { Router } from 'express';
import { currentUser, requireAuth, requireRole } from '../access/guards.ts';
import type { PrismaClient } from '../db/prisma.ts';
import { parseBody } from '../validation/parse-body.ts';
import { reasonSchema } from './order.schemas.ts';
import { changeStoreOrder, getDaySummary, listStoreOrders } from './store-order.service.ts';

type StoreOrderDependencies = { prisma: PrismaClient; jwtSecret: string };

/** Os pedidos da loja de quem está na conta. Só lojistas têm. */
export function storeOrderRoutes({ prisma, jwtSecret }: StoreOrderDependencies) {
  const router = Router();
  router.use('/store-orders', requireAuth(jwtSecret), requireRole('STORE_OWNER'));

  router.get('/store-orders', async (_req, res) => {
    res.json({ orders: await listStoreOrders(prisma, currentUser(res).id) });
  });

  router.get('/store-orders/summary', async (_req, res) => {
    res.json({ summary: await getDaySummary(prisma, currentUser(res).id) });
  });

  router.post('/store-orders/:id/accept', async (req, res) => {
    const { id } = currentUser(res);
    res.json({ order: await changeStoreOrder(prisma, id, req.params.id, 'accept') });
  });

  router.post('/store-orders/:id/preparing', async (req, res) => {
    const { id } = currentUser(res);
    res.json({ order: await changeStoreOrder(prisma, id, req.params.id, 'startPreparing') });
  });

  router.post('/store-orders/:id/ready', async (req, res) => {
    const { id } = currentUser(res);
    res.json({ order: await changeStoreOrder(prisma, id, req.params.id, 'markReady') });
  });

  router.post('/store-orders/:id/reject', async (req, res) => {
    const { reason } = parseBody(reasonSchema, req);
    const { id } = currentUser(res);
    res.json({ order: await changeStoreOrder(prisma, id, req.params.id, 'reject', reason) });
  });

  router.post('/store-orders/:id/cancel', async (req, res) => {
    const { reason } = parseBody(reasonSchema, req);
    const { id } = currentUser(res);
    res.json({ order: await changeStoreOrder(prisma, id, req.params.id, 'cancelByStore', reason) });
  });

  return router;
}
