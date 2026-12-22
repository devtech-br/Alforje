import { Router } from 'express';
import { currentUser, requireAuth, requireRole } from '../access/guards.ts';
import type { PrismaClient } from '../db/prisma.ts';
import { parseBody } from '../validation/parse-body.ts';
import { getMyStore, replaceMyStore } from './my-store.service.ts';
import { myStoreSchema } from './store.schemas.ts';

type MyStoreDependencies = { prisma: PrismaClient; jwtSecret: string };

/** A loja de quem está na conta. Só lojistas têm. */
export function myStoreRoutes({ prisma, jwtSecret }: MyStoreDependencies) {
  const router = Router();
  router.all('/my-store', requireAuth(jwtSecret), requireRole('STORE_OWNER'));

  router.get('/my-store', async (_req, res) => {
    res.json({ store: await getMyStore(prisma, currentUser(res).id) });
  });

  router.put('/my-store', async (req, res) => {
    const input = parseBody(myStoreSchema, req);
    res.json({ store: await replaceMyStore(prisma, currentUser(res).id, input) });
  });

  return router;
}
