import { compare, hash, truncates } from 'bcryptjs';

// O bcrypt é lento de propósito: quem roubar o banco leva muito tempo para testar cada
// senha. Cada ponto a mais no custo dobra esse tempo, também para quem está entrando.
const COST = 10;

// O hash de uma senha que ninguém sabe. Serve para gastar o mesmo tempo quando o e-mail
// não tem conta: uma resposta mais rápida contaria isso para quem está de fora.
const NOBODY_HASH = '$2b$10$owQIuVhhAm7ui95QbpcZ7uSim3FLOhY7Knips8AxqkBgAwy0eH38S';

export function hashPassword(password: string): Promise<string> {
  return hash(password, COST);
}

/** Passe null no lugar do hash quando a conta não existe: a resposta é sempre "não". */
export async function verifyPassword(
  password: string,
  passwordHash: string | null,
): Promise<boolean> {
  const matches = await compare(password, passwordHash ?? NOBODY_HASH);
  // O bcrypt só lê 72 bytes. Sem o truncates, a senha certa com texto sobrando entraria.
  return matches && passwordHash !== null && !truncates(password);
}
