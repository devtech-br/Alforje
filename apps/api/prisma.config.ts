// Configuração dos comandos do Prisma (os scripts "db:..." do package.json).
import { defineConfig } from 'prisma/config';
import { loadEnvFile } from './src/config/load-env-file.ts';

loadEnvFile();

export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: { path: 'prisma/migrations' },
  // Sem o "?? ''", gerar o código (que não usa o banco) falharia para quem ainda
  // não criou o .env.
  datasource: { url: process.env['DATABASE_URL'] ?? '' },
});
