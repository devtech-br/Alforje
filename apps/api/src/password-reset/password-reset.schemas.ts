import { z } from 'zod';
import { email, newPassword } from '../auth/auth.schemas.ts';

export const forgotPasswordSchema = z.object({ email });

export const resetPasswordSchema = z.object({
  token: z.string('Abra o link que chegou no seu e-mail.'),
  password: newPassword,
});

export type ResetPasswordInput = z.infer<typeof resetPasswordSchema>;
