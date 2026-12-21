import { existsSync } from 'node:fs';
import { defineConfig } from 'vitest/config';

// Os testes leem o mesmo ".env" que a API usa. Sem ele (no CI, por exemplo),
// vale o endereço do banco do docker-compose.yml.
const arquivoEnv = new URL('../../.env', import.meta.url);
if (existsSync(arquivoEnv)) process.loadEnvFile(arquivoEnv);
process.env['DATABASE_URL'] ??= 'postgresql://alforje:alforje@localhost:5432/alforje';

export default defineConfig({ test: { include: ['src/**/*.test.ts'] } });
