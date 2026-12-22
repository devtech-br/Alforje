import { Router } from 'express';
import { requireAuth, requireRole } from '../access/guards.ts';
import type { PrismaClient } from '../db/prisma.ts';
import { blockUser, changeStoreStatus, unblockUser } from './admin.service.ts';

type AdminDependencies = { prisma: PrismaClient; jwtSecret: string };

/** A moderação do app. Só administradores usam, e por enquanto não existe tela para isto. */
export function adminRoutes({ prisma, jwtSecret }: AdminDependencies) {
  const router = Router();
  router.use('/admin', requireAuth(jwtSecret), requireRole('ADMIN'));

  router.post('/admin/stores/:id/approve', async (req, res) => {
    res.json({ store: await changeStoreStatus(prisma, req.params.id, 'approve') });
  });

  router.post('/admin/stores/:id/block', async (req, res) => {
    res.json({ store: await changeStoreStatus(prisma, req.params.id, 'block') });
  });

  router.post('/admin/stores/:id/unblock', async (req, res) => {
    res.json({ store: await changeStoreStatus(prisma, req.params.id, 'unblock') });
  });

  router.post('/admin/users/:id/block', async (req, res) => {
    res.json({ user: await blockUser(prisma, req.params.id) });
  });

  router.post('/admin/users/:id/unblock', async (req, res) => {
    res.json({ user: await unblockUser(prisma, req.params.id) });
  });

  return router;
}
