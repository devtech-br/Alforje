import { globSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { expect, it } from 'vitest';

const SRC = fileURLToPath(new URL('../', import.meta.url));
const DOC = new URL('../../../../docs/erros.md', import.meta.url);

/** "409 CART_EMPTY" para cada new AppError(409, 'CART_EMPTY', ...) do código. */
function codesInCode(): string[] {
  const files = globSync('**/*.ts', { cwd: SRC }).filter(
    (file) => !file.startsWith('generated') && !file.endsWith('.test.ts'),
  );
  const found = files.flatMap((file) => [
    ...readFileSync(`${SRC}${file}`, 'utf8').matchAll(/new AppError\(\s*(\w+),\s*'(\w+)'/g),
  ]);
  // O BAD_REQUEST mantém o status que o Express escolheu. No documento, ele aparece com 400.
  const lines = found.map(([, status, code]) => `${status === 'status' ? 400 : status} ${code}`);
  return [...new Set(lines)].sort();
}

it('o docs/erros.md lista todos os códigos que a API usa, e nenhum a mais', () => {
  const rows = [...readFileSync(DOC, 'utf8').matchAll(/^\| (\d{3})\s*\| `(\w+)`/gm)];
  const documented = rows.map(([, status, code]) => `${status} ${code}`);
  expect(documented).toEqual(documented.toSorted()); // em ordem, para achar rápido
  expect(documented).toEqual(codesInCode());
});
