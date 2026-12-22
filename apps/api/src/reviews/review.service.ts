// As avaliações. Cada pedido entregue recebe uma, com duas notas: a da loja e a da entrega.
// A média da loja fica guardada na própria loja e muda junto com cada avaliação nova.
import { brasiliaDay } from '../dates/brasilia-day.ts';
import type { PrismaClient } from '../db/prisma.ts';
import { AppError } from '../errors/app-error.ts';
import type { Prisma } from '../generated/prisma/client.ts';
import { findActiveStore } from '../stores/find-active-store.ts';
import { isId } from '../validation/id.ts';
import { toPagination, toSkipAndTake, type PageInput } from '../validation/page.ts';
import type { ReviewInput } from './review.schemas.ts';

const DEADLINE_DAYS = 7;
const DAY_MS = 24 * 60 * 60_000;

/** O prazo termina no fim do sétimo dia depois da entrega, no horário de Brasília. */
export function reviewDeadline(deliveredAt: Date): Date {
  return new Date(brasiliaDay(deliveredAt).end.getTime() + DEADLINE_DAYS * DAY_MS);
}

export function createReview(
  prisma: PrismaClient,
  customerId: string,
  orderId: string,
  input: ReviewInput,
) {
  // Ou grava a avaliação e a média nova, ou não grava nada.
  return prisma.$transaction(async (tx) => {
    const order = await findOwnOrder(tx, customerId, orderId);
    // Com a loja travada, duas avaliações da mesma loja entram uma de cada vez. Sem isso, as
    // duas fariam a média sem enxergar a outra, e a última a gravar apagaria a primeira.
    await tx.$queryRaw`SELECT id FROM stores WHERE id = ${order.storeId}::uuid FOR UPDATE`;
    checkDelivery(order.statusEvents[0]?.at);
    await checkNotReviewed(tx, order.id);

    const review = await tx.review.create({
      data: { orderId: order.id, ...input },
      select: { id: true, storeRating: true, deliveryRating: true, comment: true, createdAt: true },
    });
    await updateStoreRating(tx, order.storeId);
    return review;
  });
}

/** O pedido de outra pessoa dá a mesma resposta de um que não existe. */
async function findOwnOrder(tx: Prisma.TransactionClient, customerId: string, id: string) {
  const order = isId(id)
    ? await tx.order.findFirst({
        where: { id, customerId },
        select: {
          id: true,
          storeId: true,
          // A hora da entrega é a do evento que terminou o pedido.
          statusEvents: { where: { to: 'ENTREGUE' }, select: { at: true } },
        },
      })
    : null;
  if (!order) throw new AppError(404, 'NOT_FOUND', 'Pedido não encontrado.');
  return order;
}

function checkDelivery(deliveredAt: Date | undefined): void {
  if (!deliveredAt) {
    throw new AppError(409, 'ORDER_NOT_DELIVERED', 'Você avalia o pedido depois que ele chegar.');
  }
  if (new Date() >= reviewDeadline(deliveredAt)) {
    throw new AppError(
      409,
      'REVIEW_DEADLINE_PASSED',
      `O prazo para avaliar é de ${DEADLINE_DAYS} dias depois da entrega.`,
    );
  }
}

async function checkNotReviewed(tx: Prisma.TransactionClient, orderId: string): Promise<void> {
  if (await tx.review.findUnique({ where: { orderId } })) {
    throw new AppError(409, 'ORDER_ALREADY_REVIEWED', 'Você já avaliou este pedido.');
  }
}

/** Refaz a média a partir de todas as notas, em vez de ajustar a antiga: assim ela não desvia. */
async function updateStoreRating(tx: Prisma.TransactionClient, storeId: string): Promise<void> {
  const { _avg, _count } = await tx.review.aggregate({
    where: { order: { storeId } },
    _avg: { storeRating: true },
    _count: true,
  });
  await tx.store.update({
    where: { id: storeId },
    data: { ratingAvg: _avg.storeRating ?? 0, ratingCount: _count },
  });
}

/** As avaliações de uma loja, da mais nova para a mais antiga. */
export async function listReviews(prisma: PrismaClient, slug: string, page: PageInput) {
  const { id: storeId } = await findActiveStore(prisma, slug, { id: true });
  const where = { order: { storeId } };
  const [total, rows] = await prisma.$transaction([
    prisma.review.count({ where }),
    prisma.review.findMany({
      where,
      orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
      ...toSkipAndTake(page),
      select: {
        id: true,
        storeRating: true,
        comment: true,
        createdAt: true,
        order: { select: { customer: { select: { name: true } } } },
      },
    }),
  ]);
  return {
    reviews: rows.map(({ order, ...review }) => ({
      ...review,
      // A página é aberta: mostra o primeiro nome, e não o nome completo de quem avaliou.
      customerFirstName: order.customer.name.split(' ')[0],
    })),
    pagination: toPagination(page, total),
  };
}
