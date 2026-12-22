import { Router } from 'express';
import { currentUser, requireAuth, requireRole } from '../access/guards.ts';
import type { PrismaClient } from '../db/prisma.ts';
import { parseBody, parseQuery } from '../validation/parse-body.ts';
import { cartItemSchema, cartQuerySchema } from './cart.schemas.ts';
import { clearCart, getCart, putCartItem, removeCartItem } from './cart.service.ts';

type CartDependencies = { prisma: PrismaClient; jwtSecret: string };

/** O carrinho de quem está na conta. Só clientes têm. */
export function cartRoutes({ prisma, jwtSecret }: CartDependencies) {
  const router = Router();
  router.use('/cart', requireAuth(jwtSecret), requireRole('CUSTOMER'));

  router.get('/cart', async (req, res) => {
    const { addressId } = parseQuery(cartQuerySchema, req);
    res.json({ cart: await getCart(prisma, currentUser(res).id, addressId) });
  });

  router.put('/cart/items/:menuItemId', async (req, res) => {
    const input = parseBody(cartItemSchema, req);
    const cart = await putCartItem(prisma, currentUser(res).id, req.params.menuItemId, input);
    res.json({ cart });
  });

  router.delete('/cart/items/:menuItemId', async (req, res) => {
    const cart = await removeCartItem(prisma, currentUser(res).id, req.params.menuItemId);
    res.json({ cart });
  });

  router.delete('/cart', async (_req, res) => {
    await clearCart(prisma, currentUser(res).id);
    res.status(204).end();
  });

  return router;
}
