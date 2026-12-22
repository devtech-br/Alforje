// Roda uma vez, antes de todos os testes que usam o banco: cria o banco de testes,
// se ele ainda não existir, e aplica as migrações.
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { Client } from 'pg';

const JA_EXISTE = '42P04'; // código do PostgreSQL para "esse banco já existe"

export default async function setupDatabase(): Promise<void> {
  const url = new URL(process.env['DATABASE_URL'] ?? '');
  const banco = decodeURIComponent(url.pathname.slice(1));

  // Não dá para criar um banco estando conectado nele. O "postgres" sempre existe.
  const servidor = new URL(url);
  servidor.pathname = '/postgres';
  const client = new Client({ connectionString: servidor.href });
  await client.connect();
  try {
    await client.query(`CREATE DATABASE ${client.escapeIdentifier(banco)}`);
  } catch (erro) {
    if ((erro as { code?: string }).code !== JA_EXISTE) throw erro;
  } finally {
    await client.end();
  }

  execFileSync('npm', ['run', 'db:migrate'], {
    cwd: fileURLToPath(new URL('..', import.meta.url)),
    stdio: 'pipe', // só mostra a saída se a migração falhar
  });
}
