// A troca de senha de quem esqueceu a antiga. O link do e-mail leva um token sorteado, que
// prova que a pessoa abriu aquela caixa de entrada. Quem tem o link troca a senha: por isso
// ele vale pouco tempo, uma vez só, e o banco guarda apenas o hash.
import { createHash, randomBytes } from 'node:crypto';
import { lockUser } from '../access/lock-user.ts';
import { assertNotBlocked } from '../auth/auth.service.ts';
import { hashPassword } from '../auth/password.ts';
import { endAllSessions } from '../auth/sessions.ts';
import type { PrismaClient } from '../db/prisma.ts';
import { AppError } from '../errors/app-error.ts';
import type { Mailer } from '../mail/mailer.ts';
import type { ResetPasswordInput } from './password-reset.schemas.ts';

const DURATION_MINUTES = 30;

const toHash = (token: string) => createHash('sha256').update(token).digest('hex');

type LinkDependencies = { prisma: PrismaClient; mailer: Mailer; siteUrl: string };

/** Manda o link, se o e-mail for de uma conta ativa. Se não for, não faz nada. */
export async function sendResetLink(
  { prisma, mailer, siteUrl }: LinkDependencies,
  email: string,
): Promise<void> {
  const user = await prisma.user.findUnique({ where: { email } });
  if (!user || user.status === 'BLOQUEADO') return;

  const token = randomBytes(32).toString('base64url');
  await prisma.passwordReset.create({
    data: {
      userId: user.id,
      tokenHash: toHash(token),
      expiresAt: new Date(Date.now() + DURATION_MINUTES * 60_000),
    },
  });
  await mailer.send({
    to: user.email,
    subject: 'Troque a sua senha',
    // O token vai depois do "#", a parte do endereço que o navegador nunca manda para o
    // servidor. Assim, ele não fica guardado no registro de acessos do site.
    text: [
      `Olá, ${user.name}!`,
      `Para escolher outra senha, abra este link:\n${siteUrl}/redefinir-senha#token=${token}`,
      `Ele vale por ${DURATION_MINUTES} minutos e só funciona uma vez.`,
      'Se não foi você que pediu, ignore este e-mail: a sua senha continua a mesma.',
    ].join('\n\n'),
  });
}

/** Troca a senha e tira a pessoa de todos os aparelhos: quem sabia a antiga também sai. */
export async function resetPassword(
  prisma: PrismaClient,
  { token, password }: ResetPasswordInput,
): Promise<void> {
  const tokenHash = toHash(token);
  const link = await prisma.passwordReset.findUnique({
    where: { tokenHash },
    include: { user: true },
  });
  if (!link || link.usedAt || link.expiresAt <= new Date()) throw invalidLink();
  assertNotBlocked(link.user);

  const { userId } = link;
  // Fora da transação, porque demora de propósito, e a linha da pessoa ficaria travada.
  const passwordHash = await hashPassword(password);
  await prisma.$transaction(async (tx) => {
    await lockUser(tx, userId);
    // De dois cliques juntos, o segundo espera na linha de cima e não encontra mais o link.
    const { count } = await tx.passwordReset.updateMany({
      where: { tokenHash, usedAt: null },
      data: { usedAt: new Date() },
    });
    if (count === 0) throw invalidLink();
    // Os outros links que a pessoa pediu também deixam de valer.
    await tx.passwordReset.updateMany({
      where: { userId, usedAt: null },
      data: { usedAt: new Date() },
    });
    await tx.user.update({ where: { id: userId }, data: { passwordHash } });
    await endAllSessions(tx, userId);
  });
}

/** Uma resposta só para vencido, usado e inventado: quem adivinha não aprende nada. */
const invalidLink = () =>
  new AppError(400, 'INVALID_RESET_LINK', 'Este link não vale mais. Peça outro.');
