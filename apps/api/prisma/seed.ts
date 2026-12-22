// Cria a cidade fictícia no banco: npm run db:seed
import { readDatabaseEnv } from '../src/config/env.ts';
import { createPool } from '../src/db/pool.ts';
import { createPrisma } from '../src/db/prisma.ts';
import { createLogger } from '../src/logging/logger.ts';
import { SEED_PASSWORD } from './seed/build.ts';
import { seedDatabase } from './seed/insert.ts';

const env = readDatabaseEnv(process.env);
const pool = createPool(env.DATABASE_URL, createLogger(env.LOG_LEVEL));
const prisma = createPrisma(pool);

try {
  if (await seedDatabase(prisma, new Date())) {
    console.log('Pronto: a cidade de Ribeirão dos Pastéis está no banco.');
    console.log(`Contas de exemplo (senha ${SEED_PASSWORD}):`);
    console.log('  cliente01@example.com, lojista01@example.com, entregador01@example.com');
  } else {
    console.log('O banco já tem dados, então nada foi criado.');
  }
} finally {
  await prisma.$disconnect();
  await pool.end();
}
