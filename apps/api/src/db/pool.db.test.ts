// Este teste usa o banco de verdade. Antes de rodar: docker compose up -d
import { connect, createServer, type AddressInfo, type Socket } from 'node:net';
import { afterAll, expect, it } from 'vitest';
import { createLogger } from '../logging/logger.ts';
import { checkDatabase, createPool } from './pool.ts';

const logger = createLogger('silent');
const pool = createPool(process.env['DATABASE_URL'] ?? '', logger);
const poolSemBanco = createPool('postgresql://ninguem:nada@127.0.0.1:1/nada', logger);

afterAll(async () => {
  await pool.end();
  await poolSemBanco.end();
});

it('diz que o banco está de pé', async () => {
  expect(await checkDatabase(pool)).toBe(true);
});

it('diz que o banco caiu, sem lançar erro', async () => {
  expect(await checkDatabase(poolSemBanco)).toBe(false);
});

it('não derruba a API quando uma conexão parada cai', () => {
  // Sem alguém ouvindo o evento "error", o Node encerraria o programa.
  expect(() => pool.emit('error', new Error('conexão perdida'), {} as never)).not.toThrow();
});

it('diz que o banco caiu quando ele congela no meio da conversa', async () => {
  // Um intermediário entre a API e o banco: depois de "congelar", ele não repassa mais nada.
  const banco = new URL(process.env['DATABASE_URL'] ?? '');
  const conexoes: Socket[] = [];
  let congelado = false;
  const intermediario = createServer((api) => {
    const real = connect(Number(banco.port || 5432), banco.hostname);
    conexoes.push(api, real);
    api.on('data', (dados) => void (congelado || real.write(dados)));
    real.on('data', (dados) => void api.write(dados));
    for (const conexao of [api, real]) conexao.on('error', () => {});
  });
  await new Promise<void>((pronto) => intermediario.listen(0, '127.0.0.1', pronto));
  const endereco = new URL(banco);
  endereco.host = `127.0.0.1:${(intermediario.address() as AddressInfo).port}`;
  const poolCongelado = createPool(endereco.href, logger);

  try {
    expect(await checkDatabase(poolCongelado)).toBe(true);
    congelado = true;
    expect(await checkDatabase(poolCongelado)).toBe(false);
  } finally {
    for (const conexao of conexoes) conexao.destroy();
    intermediario.close();
    await poolCongelado.end();
  }
});
