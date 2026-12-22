import type { PrismaClient } from '../db/prisma.ts';
import { AppError } from '../errors/app-error.ts';
import type { Prisma } from '../generated/prisma/client.ts';

/** Procura uma loja ativa pelo slug. O select diz quais campos trazer. */
export async function findActiveStore<Select extends Prisma.StoreSelect>(
  prisma: PrismaClient,
  slug: string,
  select: Select,
) {
  // O banco recusa, com erro, um texto com o caractere zero. Um slug nunca tem isso.
  const isSlug = /^[a-z0-9-]+$/.test(slug);
  const store = isSlug
    ? await prisma.store.findFirst({ where: { slug, status: 'ATIVA' }, select })
    : null;
  if (!store) throw new AppError(404, 'NOT_FOUND', 'Loja não encontrada.');
  return store;
}
