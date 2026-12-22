// Enche o banco local com pedidos antigos, para estudar consultas lentas.
// Uso, na raiz do projeto: npm run db:fill          (50 mil pedidos)
//                          npm run db:fill 100000   (a quantidade que você quiser)
import { readDatabaseEnv } from '../src/config/env.ts';
import { createPool } from '../src/db/pool.ts';
import { createPrisma } from '../src/db/prisma.ts';
import { createLogger } from '../src/logging/logger.ts';
import { fillDatabase } from './seed/insert.ts';

const MAX = 100_000; // acima disso, os 10 entregadores não dão conta
const count = Number(process.argv[2] ?? 50_000);
if (!Number.isInteger(count) || count < 1 || count > MAX) {
  console.error(`Informe um número inteiro de 1 a ${MAX}. Exemplo: npm run db:fill 20000`);
  process.exit(1);
}

const env = readDatabaseEnv(process.env);
const pool = createPool(env.DATABASE_URL, createLogger(env.LOG_LEVEL));
const prisma = createPrisma(pool);

const MESSAGES = {
  done: `Pronto: ${count} pedidos antigos a mais no banco.`,
  'needs-seed': 'Crie a cidade primeiro: npm run db:seed',
  'already-filled': 'O banco já foi enchido antes, então nada mudou.',
};

try {
  console.log('Criando os pedidos. Pode levar um minuto...');
  console.log(MESSAGES[await fillDatabase(prisma, count, new Date())]);
} finally {
  await prisma.$disconnect();
  await pool.end();
}
