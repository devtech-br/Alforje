import { Router } from 'express';
import type { PrismaClient } from '../db/prisma.ts';
import type { Mailer } from '../mail/mailer.ts';
import { parseBody } from '../validation/parse-body.ts';
import { forgotPasswordSchema, resetPasswordSchema } from './password-reset.schemas.ts';
import { resetPassword, sendResetLink } from './password-reset.service.ts';

type PasswordResetDependencies = {
  prisma: PrismaClient;
  /** null: sem servidor de e-mail, estas rotas não existem. */
  mailer: Mailer | null;
  siteUrl: string;
};

/** "Esqueci a senha": pedir o link e, com ele, escolher outra senha. */
export function passwordResetRoutes({ prisma, mailer, siteUrl }: PasswordResetDependencies) {
  const router = Router();
  if (!mailer) return router;

  router.post('/auth/forgot-password', (req, res) => {
    const { email } = parseBody(forgotPasswordSchema, req);
    // 202 = "recebi, vou fazer". A resposta sai antes do trabalho e é sempre igual. Senão, o
    // texto ou a demora contaria para qualquer um quais e-mails têm conta.
    res.status(202).end();
    sendResetLink({ prisma, mailer, siteUrl }, email).catch((erro: unknown) => {
      req.log.error({ err: erro }, 'não foi possível mandar o link de troca de senha');
    });
  });

  router.post('/auth/reset-password', async (req, res) => {
    await resetPassword(prisma, parseBody(resetPasswordSchema, req));
    res.status(204).end();
  });

  return router;
}
