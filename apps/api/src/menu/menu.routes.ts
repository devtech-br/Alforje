import { Router } from 'express';
import { currentUser, requireAuth, requireRole } from '../access/guards.ts';
import type { PrismaClient } from '../db/prisma.ts';
import type { ImageStorage } from '../images/image-storage.ts';
import { readUpload, uploadedBytes } from '../images/upload.ts';
import { parseBody } from '../validation/parse-body.ts';
import { menuCategorySchema, menuItemSchema } from './menu.schemas.ts';
import {
  createCategory,
  createItem,
  deleteCategory,
  deleteItem,
  getMenu,
  getMyMenu,
  replaceCategory,
  replaceItem,
  replacePhoto,
} from './menu.service.ts';

type MenuDependencies = { prisma: PrismaClient; jwtSecret: string; images: ImageStorage };

/** O cardápio: aberto para quem quer ver, e só do dono para mudar. */
export function menuRoutes({ prisma, jwtSecret, images }: MenuDependencies) {
  const router = Router();

  router.get('/stores/:slug/menu', async (req, res) => {
    res.json({ categories: await getMenu(prisma, req.params.slug) });
  });

  router.use('/my-store/menu', requireAuth(jwtSecret), requireRole('STORE_OWNER'));

  router.get('/my-store/menu/categories', async (_req, res) => {
    res.json({ categories: await getMyMenu(prisma, currentUser(res).id) });
  });

  router.post('/my-store/menu/categories', async (req, res) => {
    const input = parseBody(menuCategorySchema, req);
    res.status(201).json({ category: await createCategory(prisma, currentUser(res).id, input) });
  });

  router.put('/my-store/menu/categories/:id', async (req, res) => {
    const input = parseBody(menuCategorySchema, req);
    const category = await replaceCategory(prisma, currentUser(res).id, req.params.id, input);
    res.json({ category });
  });

  router.delete('/my-store/menu/categories/:id', async (req, res) => {
    await deleteCategory(prisma, currentUser(res).id, req.params.id);
    res.status(204).end();
  });

  router.post('/my-store/menu/items', async (req, res) => {
    const input = parseBody(menuItemSchema, req);
    res.status(201).json({ item: await createItem(prisma, currentUser(res).id, input) });
  });

  router.put('/my-store/menu/items/:id', async (req, res) => {
    const input = parseBody(menuItemSchema, req);
    const item = await replaceItem(prisma, currentUser(res).id, req.params.id, input);
    res.json({ item });
  });

  router.delete('/my-store/menu/items/:id', async (req, res) => {
    await deleteItem(prisma, images, currentUser(res).id, req.params.id);
    res.status(204).end();
  });

  router.post('/my-store/menu/items/:id/photo', readUpload, async (req, res) => {
    const upload = uploadedBytes(req);
    const item = await replacePhoto(prisma, images, currentUser(res).id, req.params.id, upload);
    res.json({ item });
  });

  return router;
}
