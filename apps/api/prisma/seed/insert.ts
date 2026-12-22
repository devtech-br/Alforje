import type { PrismaClient } from '../../src/db/prisma.ts';
import type { Prisma } from '../../src/generated/prisma/client.ts';
import { buildCity, buildSeedData } from './build.ts';
import { createOrderBuilder, type OrderHistory } from './build-orders.ts';
import { createRandom } from './random.ts';

const DAY_MS = 24 * 60 * 60_000;
const FILL_SEED = 3;
const BATCH_SIZE = 1_000;

/** Grava a cidade fictícia. Só age num banco vazio; devolve se gravou ou não. */
export async function seedDatabase(prisma: PrismaClient, now: Date): Promise<boolean> {
  const alreadyHasData = (await prisma.user.count()) > 0 || (await prisma.district.count()) > 0;
  if (alreadyHasData) return false;

  const data = buildSeedData(now);
  // Uma transação: ou grava tudo, ou não grava nada. A ordem importa, porque o banco não
  // aceita um endereço de um bairro que ainda não existe.
  await prisma.$transaction(
    async (tx) => {
      await tx.district.createMany({ data: data.districts });
      await tx.user.createMany({ data: data.users });
      await tx.courierStatus.createMany({ data: data.courierStatuses });
      await tx.address.createMany({ data: data.addresses });
      await tx.store.createMany({ data: data.stores });
      await tx.openingHour.createMany({ data: data.openingHours });
      await tx.menuCategory.createMany({ data: data.menuCategories });
      await tx.menuItem.createMany({ data: data.menuItems });
      await insertOrders(tx, data);
    },
    { timeout: 60_000 }, // o normal do Prisma é 5 segundos, pouco para um computador lento
  );
  return true;
}

/**
 * Acrescenta muitos pedidos antigos, para o banco ficar grande o bastante para uma
 * consulta lenta ser lenta de verdade. São anteriores a todos os pedidos que já existem.
 */
export async function fillDatabase(
  prisma: PrismaClient,
  count: number,
  now: Date,
): Promise<'done' | 'needs-seed' | 'already-filled'> {
  const city = buildCity(now);
  const store = await prisma.store.findUnique({ where: { id: city.stores[0]!.id } });
  const oldest = await prisma.order.findFirst({ orderBy: { createdAt: 'asc' } });
  if (!store || !oldest) return 'needs-seed';

  // O sorteio é sempre o mesmo, então o id do primeiro pedido também. Se ele já está no
  // banco, este comando já rodou.
  const firstId = createRandom(FILL_SEED).uuid();
  if (await prisma.order.findUnique({ where: { id: firstId } })) return 'already-filled';

  const existing = await prisma.order.findMany({ select: { code: true } });
  const buildOrders = createOrderBuilder(city, {
    random: createRandom(FILL_SEED),
    days: 3 * 365,
    latest: new Date(oldest.createdAt.getTime() - DAY_MS),
    usedCodes: new Set(existing.map(({ code }) => code)),
  });
  await prisma.$transaction(
    async (tx) => {
      // Em lotes: todos os pedidos de uma vez não caberiam na memória.
      for (let missing = count; missing > 0; missing -= BATCH_SIZE) {
        const history = buildOrders(Math.min(missing, BATCH_SIZE));
        await insertRows(tx, 'orders', history.orders);
        await insertRows(tx, 'order_items', history.orderItems);
        await insertRows(tx, 'order_status_events', history.statusEvents);
        await insertRows(tx, 'payments', history.payments);
        await insertRows(tx, 'deliveries', history.deliveries);
      }
    },
    { timeout: 10 * 60_000 },
  );
  return 'done';
}

/** Campos com nome diferente no banco. Nos outros, basta trocar createdAt por created_at. */
const RENAMED: Record<string, string> = { from: 'from_status', to: 'to_status' };

/**
 * Grava muitas linhas com um INSERT só. Com centenas de milhares de linhas, o createMany do
 * Prisma demora e gasta muita memória; aqui, o banco recebe o lote inteiro como um texto JSON
 * e ele mesmo o transforma em linhas da tabela.
 *
 * O nome da tabela e os das colunas entram direto no SQL. Só é seguro porque eles vêm deste
 * arquivo: nunca faça isso com um texto que a pessoa digitou.
 */
async function insertRows(tx: Prisma.TransactionClient, table: string, rows: object[]) {
  const toColumn = (field: string) =>
    RENAMED[field] ?? field.replace(/[A-Z]/g, (letter) => `_${letter.toLowerCase()}`);
  const records = rows.map((row) =>
    Object.fromEntries(Object.entries(row).map(([field, value]) => [toColumn(field), value])),
  );
  if (!records[0]) return;
  const columns = Object.keys(records[0]).join(', ');
  await tx.$executeRawUnsafe(
    `INSERT INTO ${table} (${columns})
     SELECT ${columns} FROM json_populate_recordset(NULL::${table}, $1::json)`,
    JSON.stringify(records),
  );
}

async function insertOrders(tx: Prisma.TransactionClient, history: OrderHistory): Promise<void> {
  await tx.order.createMany({ data: history.orders });
  await tx.orderItem.createMany({ data: history.orderItems });
  await tx.orderStatusEvent.createMany({ data: history.statusEvents });
  await tx.payment.createMany({ data: history.payments });
  await tx.delivery.createMany({ data: history.deliveries });
  await tx.review.createMany({ data: history.reviews });
}
