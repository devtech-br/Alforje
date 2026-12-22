import { z } from 'zod';

const BCRYPT_MAX_BYTES = 72;
const byteLength = (text: string) => new TextEncoder().encode(text).length;

// "Ana@X.com " e "ana@x.com" são a mesma pessoa. O texto é arrumado antes de ser conferido.
const email = z
  .string('Informe o e-mail.')
  .trim()
  .toLowerCase()
  .max(254, 'O e-mail é longo demais.')
  .pipe(z.email('Este e-mail não é válido.'));

export const registerSchema = z.object({
  name: z
    .string('Informe o nome.')
    .trim()
    .min(1, 'Informe o nome.')
    .max(120, 'O nome pode ter até 120 caracteres.')
    // Caracteres de controle não aparecem na tela, e o banco recusa um deles.
    .regex(/^\P{Cc}*$/u, 'O nome tem um caractere inválido.'),
  email,
  password: z
    .string('Informe a senha.')
    .min(8, 'A senha precisa de pelo menos 8 caracteres.')
    .regex(/\p{L}/u, 'A senha precisa de pelo menos uma letra.')
    .regex(/[0-9]/, 'A senha precisa de pelo menos um número.')
    // O bcrypt ignora o que passa de 72 bytes. Uma letra com acento ocupa 2.
    .refine((text) => byteLength(text) <= BCRYPT_MAX_BYTES, 'A senha é longa demais.'),
});

// No login, as regras da senha ficam de fora: ou ela é a certa, ou não é.
export const loginSchema = z.object({
  email,
  password: z.string('Informe a senha.').min(1, 'Informe a senha.'),
});

export type RegisterInput = z.infer<typeof registerSchema>;
export type LoginInput = z.infer<typeof loginSchema>;
