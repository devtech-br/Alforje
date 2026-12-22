import { Router, type RequestHandler } from 'express';
import { currentUser, requireAuth, requireRole } from '../access/guards.ts';
import { findOwnAddress } from '../addresses/address.service.ts';
import type { PrismaClient } from '../db/prisma.ts';
import { parseQuery } from '../validation/parse-body.ts';
import { storeListSchema } from './store.schemas.ts';
import { getStore, listStores } from './store.service.ts';

type StoreDependencies = { prisma: PrismaClient; jwtSecret: string };

/** As lojas, para quem quer pedir. Ver não exige login. Escolher um endereço exige. */
export function storeRoutes({ prisma, jwtSecret }: StoreDependencies) {
  const router = Router();

  router.get(
    '/stores',
    whenAddressChosen(requireAuth(jwtSecret)),
    whenAddressChosen(requireRole('CUSTOMER')),
    async (req, res) => {
      const { addressId, ...filters } = parseQuery(storeListSchema, req);
      const destination = addressId
        ? await findOwnAddress(prisma, currentUser(res).id, addressId)
        : null;
      res.json(await listStores(prisma, { ...filters, destination }));
    },
  );

  router.get('/stores/:slug', async (req, res) => {
    res.json({ store: await getStore(prisma, req.params.slug) });
  });

  return router;
}

/** Só chama o porteiro quando a pessoa mandou um endereço: ele é de alguém, e a lista não. */
function whenAddressChosen(guard: RequestHandler): RequestHandler {
  return (req, res, next) =>
    req.query['addressId'] === undefined ? next() : guard(req, res, next);
}
