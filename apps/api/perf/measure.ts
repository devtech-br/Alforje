// Mede o tempo de resposta das duas páginas mais visitadas: a lista de lojas e o cardápio.
// Uso, com o banco no ar e a cidade de exemplo criada: npm run perf
//
// A regra do projeto: 95% das respostas em até 500 ms. Se passar disso, o comando falha.
import { once } from 'node:events';
import type { AddressInfo } from 'node:net';
import autocannon, { type Result } from 'autocannon';
import { createApp } from '../src/app.ts';
import { readDatabaseEnv } from '../src/config/env.ts';
import { checkDatabase, createPool } from '../src/db/pool.ts';
import { createPrisma } from '../src/db/prisma.ts';
import { createDiskStorage } from '../src/images/image-storage.ts';
import { createLogger } from '../src/logging/logger.ts';
import { percentile } from './percentile.ts';

const LIMIT_MS = 500;
const PEOPLE = 10; // quantas pessoas pedem a página ao mesmo tempo, sem parar
const SECONDS = 10;

type Measure = { p95: number; count: number; failures: number };

/** Repete a mesma requisição por alguns segundos e anota o tempo de cada resposta. */
async function measure(url: string, seconds: number): Promise<Measure> {
  const times: number[] = [];
  const { non2xx, errors } = await new Promise<Result>((resolve, reject) => {
    const options = { url, connections: PEOPLE, duration: seconds };
    const run = autocannon(options, (erro, result) => (erro ? reject(erro) : resolve(result)));
    run.on('response', (_client, _status, _bytes, time) => times.push(time));
  });
  return { p95: percentile(times, 95), count: times.length, failures: non2xx + errors };
}

const env = readDatabaseEnv(process.env);
const logger = createLogger('silent'); // escrever no terminal também leva tempo
const pool = createPool(env.DATABASE_URL, logger);
const prisma = createPrisma(pool);
const server = createApp({
  checkDatabase: () => checkDatabase(pool, logger),
  images: createDiskStorage('uploads', logger),
  logger,
  mailer: null,
  prisma,
  jwtSecret: 'segredo-usado-so-na-medicao-de-tempo',
  secureCookie: false,
  siteUrl: 'http://localhost:5173',
  clientIpHeader: '',
}).listen(0, '127.0.0.1'); // porta 0: o sistema escolhe uma livre

try {
  await once(server, 'listening');
  const api = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api/v1`;
  const store = await prisma.store.findFirst({
    where: { status: 'ATIVA' },
    orderBy: { slug: 'asc' },
  });
  if (!store) throw new Error('O banco está vazio. Rode antes: npm run db:seed');

  const pages = { 'lista de lojas': `${api}/stores`, cardápio: `${api}/stores/${store.slug}/menu` };
  for (const [name, url] of Object.entries(pages)) {
    await measure(url, 1); // as primeiras respostas são mais lentas, e não contam
    const { p95, count, failures } = await measure(url, SECONDS);
    const isOk = failures === 0 && p95 <= LIMIT_MS;
    console.log(
      `${isOk ? 'ok   ' : 'FALHA'} - ${name}: 95% em até ${p95.toFixed(0)} ms ` +
        `(limite: ${LIMIT_MS} ms), ${count} respostas, ${failures} com erro`,
    );
    if (!isOk) process.exitCode = 1;
  }
} finally {
  server.close();
  await prisma.$disconnect();
  await pool.end();
}
