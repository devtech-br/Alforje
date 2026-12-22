// A loja vista pelo dono. Cada lojista tem uma loja só, e por isso as rotas não levam o id
// dela: a API descobre pela conta. Assim, não há como pedir a loja de outra pessoa.
import { findPlace } from '../city/find-place.ts';
import type { PrismaClient } from '../db/prisma.ts';
import { AppError } from '../errors/app-error.ts';
import type { Prisma } from '../generated/prisma/client.ts';
import type { ImageStorage } from '../images/image-storage.ts';
import { replaceImage } from '../images/upload.ts';
import type { MyStoreInput } from './store.schemas.ts';
import { storeFields, toStorePage } from './store.service.ts';

/** O dono vê também o status, para saber se a loja já foi aprovada. */
const ownerFields = { ...storeFields, status: true } satisfies Prisma.StoreSelect;

const storeNotFound = () => new AppError(404, 'NOT_FOUND', 'Você ainda não tem uma loja.');

export async function getMyStore(prisma: PrismaClient, ownerId: string) {
  const store = await prisma.store.findUnique({ where: { ownerId }, select: ownerFields });
  if (!store) throw storeNotFound();
  return toStorePage(store);
}

export function replaceMyStore(prisma: PrismaClient, ownerId: string, input: MyStoreInput) {
  return prisma.$transaction(async (tx) => {
    const id = await lockMyStore(tx, ownerId);
    const store = await tx.store.update({
      where: { id },
      data: {
        ...(await findPlace(tx, input)),
        name: input.name,
        category: input.category,
        deliveryRadiusKm: input.deliveryRadiusKm,
        minOrderCents: input.minOrderCents,
        avgPrepMinutes: input.avgPrepMinutes,
        // Os horários são trocados por inteiro: saem os antigos e entram os que vieram.
        openingHours: { deleteMany: {}, create: input.openingHours },
      },
      select: ownerFields,
    });
    return toStorePage(store);
  });
}

export function replaceLogo(
  prisma: PrismaClient,
  images: ImageStorage,
  ownerId: string,
  upload: Buffer,
) {
  return replaceImage(images, upload, (newName) =>
    prisma.$transaction(async (tx) => {
      const id = await lockMyStore(tx, ownerId);
      const { logoPath } = await tx.store.findUniqueOrThrow({ where: { id } });
      const store = await tx.store.update({
        where: { id },
        data: { logoPath: newName },
        select: ownerFields,
      });
      return { oldName: logoPath, result: toStorePage(store) };
    }),
  );
}

/** O id da loja de quem está na conta. */
export async function findMyStoreId(prisma: PrismaClient, ownerId: string): Promise<string> {
  const store = await prisma.store.findUnique({ where: { ownerId }, select: { id: true } });
  if (!store) throw storeNotFound();
  return store.id;
}

/**
 * Trava a linha da loja até o fim da transação e devolve o id. Com isso, as mudanças na
 * loja e no cardápio dela acontecem uma de cada vez, mesmo com dois cliques juntos.
 */
export async function lockMyStore(tx: Prisma.TransactionClient, ownerId: string): Promise<string> {
  const [store] = await tx.$queryRaw<{ id: string }[]>`
    SELECT id FROM stores WHERE owner_id = ${ownerId}::uuid FOR UPDATE`;
  if (!store) throw storeNotFound();
  return store.id;
}
