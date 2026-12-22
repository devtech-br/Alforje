import { defineConfig } from 'vitest/config';
import { loadEnvFile } from './src/config/load-env-file.ts';
import { testDatabaseUrl } from './test/database-url.ts';

// Os testes leem o mesmo ".env" que a API usa. Sem ele (no CI, por exemplo),
// vale o endereço do banco do docker-compose.yml.
loadEnvFile();

// Os testes apagam e recriam dados o tempo todo. Por isso usam um banco só deles, no
// mesmo servidor: o banco do seu dia a dia nunca é tocado.
process.env['DATABASE_URL'] = testDatabaseUrl(
  process.env['DATABASE_URL'] ?? 'postgresql://alforje:alforje@localhost:5432/alforje',
);

export default defineConfig({
  test: {
    projects: [
      {
        // Rápidos e sem banco.
        test: {
          name: 'unit',
          include: ['{src,prisma,test,perf}/**/*.test.ts'],
          exclude: ['**/*.db.test.ts'],
        },
      },
      {
        // Com o banco de verdade. Um arquivo por vez, porque todos dividem o mesmo banco.
        test: {
          name: 'db',
          include: ['{src,prisma,test}/**/*.db.test.ts'],
          globalSetup: 'test/setup-database.ts',
          fileParallelism: false,
        },
      },
    ],
  },
});
