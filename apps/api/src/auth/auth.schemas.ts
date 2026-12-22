import { truncates } from 'bcryptjs';
import { z } from 'zod';
import { requiredText } from '../validation/text.ts';

// "Ana@X.com " e "ana@x.com" são a mesma pessoa. O texto é arrumado antes de ser conferido.
export const email = z
  .string('Informe o e-mail.')
  .trim()
  .toLowerCase()
  .max(254, 'O e-mail é longo demais.')
  .pipe(z.email('Este e-mail não é válido.'));

/** As regras de uma senha nova, no cadastro e na troca. */
export const newPassword = z
  .string('Informe a senha.')
  .min(8, 'A senha precisa de pelo menos 8 caracteres.')
  .refine((text) => /\p{L}/u.test(text), 'A senha precisa de pelo menos uma letra.')
  .regex(/[0-9]/, 'A senha precisa de pelo menos um número.')
  // O bcrypt ignora o que passa de 72 bytes. Uma letra com acento ocupa 2.
  .refine((text) => !truncates(text), 'A senha é longa demais.');

export const registerSchema = z.object({
  name: requiredText({ label: 'O nome', missing: 'Informe o nome.', max: 120 }),
  email,
  password: newPassword,
});

// No login, as regras da senha ficam de fora: ou ela é a certa, ou não é.
export const loginSchema = z.object({
  email,
  password: z.string('Informe a senha.').min(1, 'Informe a senha.'),
});

export type RegisterInput = z.infer<typeof registerSchema>;
export type LoginInput = z.infer<typeof loginSchema>;
