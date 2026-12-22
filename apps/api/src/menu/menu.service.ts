// O cardápio: categorias ("Pratos", "Bebidas") com itens dentro.
// Quem muda é só o dono da loja. O que é de outra loja responde como se não existisse.
import { z } from 'zod';
import type { PrismaClient } from '../db/prisma.ts';
import { AppError } from '../errors/app-error.ts';
import type { Prisma } from '../generated/prisma/client.ts';
import { findMyStoreId, lockMyStore } from '../stores/my-store.service.ts';
import { findActiveStore } from '../stores/store.service.ts';
import type { MenuCategoryInput, MenuItemInput } from './menu.schemas.ts';

const LAST_POSITION = 999;

const categoryFields = {
  id: true,
  name: true,
  position: true,
} satisfies Prisma.MenuCategorySelect;

const itemFields = {
  id: true,
  menuCategoryId: true,
  name: true,
  description: true,
  priceCents: true,
  isAvailable: true,
} satisfies Prisma.MenuItemSelect;

/** O cardápio que o cliente vê. Os itens indisponíveis aparecem, marcados. */
export async function getMenu(prisma: PrismaClient, slug: string) {
  const { id } = await findActiveStore(prisma, slug, { id: true });
  const categories = await listCategories(prisma, id);
  return categories.filter(({ items }) => items.length > 0);
}

/** O cardápio que o dono vê: tem também as categorias vazias, para ele preencher. */
export async function getMyMenu(prisma: PrismaClient, ownerId: string) {
  return listCategories(prisma, await findMyStoreId(prisma, ownerId));
}

async function listCategories(prisma: PrismaClient, storeId: string) {
  const categories = await prisma.menuCategory.findMany({
    where: { storeId },
    select: { ...categoryFields, items: { select: itemFields } },
  });
  // Quem ordena os nomes é o JavaScript, com as regras do português (veja district.routes.ts).
  const byName = (a: { name: string }, b: { name: string }) =>
    a.name.localeCompare(b.name, 'pt-BR');
  for (const { items } of categories) items.sort(byName);
  return categories.sort((a, b) => a.position - b.position || byName(a, b));
}

// ---------- Categorias ----------

export function createCategory(prisma: PrismaClient, ownerId: string, input: MenuCategoryInput) {
  return prisma.$transaction(async (tx) => {
    const storeId = await lockMyStore(tx, ownerId);
    await checkNameIsFree(tx, storeId, input.name);
    const position = input.position ?? (await nextPosition(tx, storeId));
    return tx.menuCategory.create({
      data: { storeId, name: input.name, position },
      select: categoryFields,
    });
  });
}

export function replaceCategory(
  prisma: PrismaClient,
  ownerId: string,
  categoryId: string,
  input: MenuCategoryInput,
) {
  return prisma.$transaction(async (tx) => {
    const storeId = await lockMyStore(tx, ownerId);
    const current = await findOwnCategory(tx, storeId, categoryId);
    if (input.name !== current.name) await checkNameIsFree(tx, storeId, input.name);
    return tx.menuCategory.update({
      where: { id: current.id },
      data: { name: input.name, position: input.position ?? current.position },
      select: categoryFields,
    });
  });
}

/** Só apaga uma categoria vazia: um clique errado não pode levar os itens junto. */
export function deleteCategory(prisma: PrismaClient, ownerId: string, categoryId: string) {
  return prisma.$transaction(async (tx) => {
    const storeId = await lockMyStore(tx, ownerId);
    const { id } = await findOwnCategory(tx, storeId, categoryId);
    if ((await tx.menuItem.count({ where: { menuCategoryId: id } })) > 0) {
      throw new AppError(
        409,
        'MENU_CATEGORY_NOT_EMPTY',
        'Esta categoria tem itens. Apague ou mude os itens de categoria primeiro.',
      );
    }
    await tx.menuCategory.delete({ where: { id } });
  });
}

async function nextPosition(tx: Prisma.TransactionClient, storeId: string): Promise<number> {
  const { _max } = await tx.menuCategory.aggregate({
    where: { storeId },
    _max: { position: true },
  });
  return Math.min((_max.position ?? -1) + 1, LAST_POSITION);
}

async function checkNameIsFree(tx: Prisma.TransactionClient, storeId: string, name: string) {
  if (await tx.menuCategory.findUnique({ where: { storeId_name: { storeId, name } } })) {
    throw new AppError(
      409,
      'MENU_CATEGORY_NAME_TAKEN',
      'O seu cardápio já tem uma categoria com este nome.',
    );
  }
}

async function findOwnCategory(tx: Prisma.TransactionClient, storeId: string, id: string) {
  const category = isId(id) ? await tx.menuCategory.findFirst({ where: { id, storeId } }) : null;
  if (!category) throw new AppError(404, 'NOT_FOUND', 'Categoria não encontrada.');
  return category;
}

// ---------- Itens ----------

export function createItem(prisma: PrismaClient, ownerId: string, input: MenuItemInput) {
  return prisma.$transaction(async (tx) => {
    const storeId = await lockMyStore(tx, ownerId);
    await checkItemCategory(tx, storeId, input.menuCategoryId);
    return tx.menuItem.create({ data: input, select: itemFields });
  });
}

export function replaceItem(
  prisma: PrismaClient,
  ownerId: string,
  itemId: string,
  input: MenuItemInput,
) {
  return prisma.$transaction(async (tx) => {
    const storeId = await lockMyStore(tx, ownerId);
    const { id } = await findOwnItem(tx, storeId, itemId);
    await checkItemCategory(tx, storeId, input.menuCategoryId);
    return tx.menuItem.update({ where: { id }, data: input, select: itemFields });
  });
}

export function deleteItem(prisma: PrismaClient, ownerId: string, itemId: string) {
  return prisma.$transaction(async (tx) => {
    const storeId = await lockMyStore(tx, ownerId);
    const { id } = await findOwnItem(tx, storeId, itemId);
    await tx.menuItem.delete({ where: { id } });
  });
}

/** Sem esta conferência, um lojista poria itens no cardápio de outra loja. */
async function checkItemCategory(tx: Prisma.TransactionClient, storeId: string, id: string) {
  if (!(await tx.menuCategory.findFirst({ where: { id, storeId } }))) {
    throw new AppError(422, 'VALIDATION_ERROR', 'Confira os campos enviados.', [
      { field: 'menuCategoryId', message: 'Escolha uma categoria do seu cardápio.' },
    ]);
  }
}

async function findOwnItem(tx: Prisma.TransactionClient, storeId: string, id: string) {
  const item = isId(id)
    ? await tx.menuItem.findFirst({ where: { id, menuCategory: { storeId } } })
    : null;
  if (!item) throw new AppError(404, 'NOT_FOUND', 'Item não encontrado.');
  return item;
}

/** O banco recusa, com erro, procurar por um id que não tem o formato de um id. */
const isId = (text: string) => z.uuid().safeParse(text).success;
