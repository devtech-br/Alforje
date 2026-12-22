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
