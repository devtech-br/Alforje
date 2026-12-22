import { expect, it } from 'vitest';
import { testDatabaseUrl } from './database-url.ts';

it('troca só o nome do banco', () => {
  expect(testDatabaseUrl('postgresql://ana:segredo@localhost:5433/alforje?sslmode=disable')).toBe(
    'postgresql://ana:segredo@localhost:5433/alforje_test?sslmode=disable',
  );
});

it('não acrescenta o final duas vezes', () => {
  const url = 'postgresql://ana:segredo@localhost:5432/alforje_test';
  expect(testDatabaseUrl(url)).toBe(url);
});
