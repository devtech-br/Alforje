import { Pool } from 'pg';
import type { Logger } from 'pino';

// Sem limite de tempo, um banco fora do ar deixaria a requisição esperando para sempre.
const TIMEOUT_MS = 2_000;

/** Um "pool" guarda conexões abertas com o banco para reaproveitar, porque abrir é lento. */
export function createPool(connectionString: string, logger: Logger): Pool {
  const pool = new Pool({
    connectionString,
    connectionTimeoutMillis: TIMEOUT_MS,
  });
  // Uma conexão parada pode cair (o banco reiniciou, por exemplo). Se ninguém ouvir este
  // evento, o Node encerra a API inteira. O pool abre outra conexão quando precisar.
  pool.on('error', (erro) => logger.warn({ err: erro }, 'uma conexão com o banco caiu'));
  return pool;
}

/** Faz a consulta mais simples que existe, só para saber se o banco responde. */
export async function checkDatabase(pool: Pool, logger: Logger): Promise<boolean> {
  try {
    // O "query_timeout" vale para o banco que congelou: a conexão existe, mas ninguém responde.
    const query = { text: 'SELECT 1', query_timeout: TIMEOUT_MS };
    await pool.query(query);
    return true;
  } catch (erro) {
    // Senha errada, porta errada ou banco parado: a causa fica no log.
    logger.warn({ err: erro }, 'o banco não respondeu');
    return false;
  }
}
