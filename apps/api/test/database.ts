import { expect, vi } from 'vitest';
import { createPool } from '../src/db/pool.ts';
import { createPrisma, type PrismaClient } from '../src/db/prisma.ts';
import { createLogger } from '../src/logging/logger.ts';

/** Abre o banco de testes. Chame o close() no afterAll do arquivo de teste. */
export function openTestDatabase() {
  const pool = createPool(process.env['DATABASE_URL'] ?? '', createLogger('silent'));
  const prisma = createPrisma(pool);
  const close = async () => {
    await prisma.$disconnect();
    await pool.end();
  };
  return { prisma, close };
}

/** Apaga todos os dados e mantém as tabelas. Só funciona no banco de testes. */
export async function clearDatabase(prisma: PrismaClient): Promise<void> {
  const [banco] = await prisma.$queryRaw<{ name: string }[]>`SELECT current_database() AS name`;
  if (!banco?.name.endsWith('_test')) {
    throw new Error('clearDatabase só pode apagar o banco de testes.');
  }
  // Pessoas e bairros são o começo de tudo: o CASCADE leva junto quem depende deles.
  await prisma.$executeRaw`TRUNCATE users, districts CASCADE`;
}

/**
 * Segura uma linha do banco até todas as requisições estarem esperando por ela, e só então
 * solta. Serve para testar cliques que chegam juntos sem depender da sorte.
 */
export async function holdingRow<Result>(
  prisma: PrismaClient,
  table: 'orders' | 'stores' | 'users',
  id: string,
  send: () => PromiseLike<Result>[],
): Promise<Result[]> {
  let results: Promise<Result[]> | undefined;
  await prisma.$transaction(async (tx) => {
    // O nome da tabela não pode ir como valor. Aqui é seguro: só existem três opções.
    await tx.$queryRawUnsafe(`SELECT id FROM ${table} WHERE id = $1::uuid FOR UPDATE`, id);
    const requests = send();
    results = Promise.all(requests);
    await vi.waitFor(async () => {
      const [queue] = await prisma.$queryRaw<{ total: number }[]>`
        SELECT count(*)::int AS total FROM pg_stat_activity
        WHERE datname = current_database() AND wait_event_type = 'Lock'`;
      expect(queue?.total).toBe(requests.length);
    }, 4_000);
  });
  return results ?? [];
}
