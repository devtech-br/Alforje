import { existsSync } from 'node:fs';

/**
 * Lê o ".env" da raiz do projeto, se ele existir. Quem usa são as ferramentas (testes e
 * Prisma); a API recebe o mesmo arquivo pelo comando "npm run dev:api".
 */
export function loadEnvFile(): void {
  const arquivo = new URL('../../../../.env', import.meta.url);
  if (existsSync(arquivo)) process.loadEnvFile(arquivo);
}
