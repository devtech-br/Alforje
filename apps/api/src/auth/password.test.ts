import { getRounds } from 'bcryptjs';
import { expect, it } from 'vitest';
import { hashPassword, verifyPassword } from './password.ts';

it('confere a senha certa e recusa a errada', async () => {
  const hash = await hashPassword('segredo123');
  expect(await verifyPassword('segredo123', hash)).toBe(true);
  expect(await verifyPassword('segredo124', hash)).toBe(false);
});

it('não guarda a senha, e a mesma senha gera um hash diferente a cada vez', async () => {
  const [um, outro] = [await hashPassword('segredo123'), await hashPassword('segredo123')];
  expect(um).not.toContain('segredo123');
  expect(um).not.toBe(outro);
});

it('usa sempre o mesmo custo', async () => {
  expect(getRounds(await hashPassword('segredo123'))).toBe(10);
});

it('recusa quando não existe conta', async () => {
  expect(await verifyPassword('qualquer1', null)).toBe(false);
});
