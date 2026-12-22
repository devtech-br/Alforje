import { Router } from 'express';
import { currentUser, requireAuth, requireRole } from '../access/guards.ts';
import type { PrismaClient } from '../db/prisma.ts';
import { parseBody } from '../validation/parse-body.ts';
import { addressSchema } from './address.schemas.ts';
import { createAddress, deleteAddress, listAddresses, replaceAddress } from './address.service.ts';

type AddressDependencies = { prisma: PrismaClient; jwtSecret: string };

/** Os endereços de entrega de quem está na conta. Só clientes têm. */
export function addressRoutes({ prisma, jwtSecret }: AddressDependencies) {
  const router = Router();
  router.use('/me/addresses', requireAuth(jwtSecret), requireRole('CUSTOMER'));

  router.get('/me/addresses', async (_req, res) => {
    res.json({ addresses: await listAddresses(prisma, currentUser(res).id) });
  });

  router.post('/me/addresses', async (req, res) => {
    const input = parseBody(addressSchema, req);
    res.status(201).json({ address: await createAddress(prisma, currentUser(res).id, input) });
  });

  router.put('/me/addresses/:id', async (req, res) => {
    const input = parseBody(addressSchema, req);
    const address = await replaceAddress(prisma, currentUser(res).id, req.params.id, input);
    res.json({ address });
  });

  router.delete('/me/addresses/:id', async (req, res) => {
    await deleteAddress(prisma, currentUser(res).id, req.params.id);
    res.status(204).end();
  });

  return router;
}
