// A sessão: o que mantém a pessoa dentro depois que o token de acesso vence.
//
// O refresh token é um texto sorteado, sem nenhum significado. O navegador guarda o texto,
// e o banco guarda só o hash dele: quem copiar o banco não consegue entrar na conta de
// ninguém. Cada token vale uma vez: ao renovar, ele é trocado por outro.
import { createHash, randomBytes } from 'node:crypto';
import { lockUser } from '../access/lock-user.ts';
import { AppError } from '../errors/app-error.ts';
import type { PrismaClient } from '../db/prisma.ts';
import type { Prisma, User } from '../generated/prisma/client.ts';
import { assertNotBlocked, invalidCredentials } from './auth.service.ts';

export const SESSION_DURATION_MS = 7 * 24 * 60 * 60_000;
// Duas abas podem renovar no mesmo instante, com o mesmo token. Uma repetição tão próxima
// assim não é tratada como roubo.
const SIMULTANEOUS_MS = 10_000;

// O sha256 é rápido, e aqui isso não é problema: ninguém adivinha um texto sorteado de 32
// bytes. O bcrypt é para senhas, que as pessoas escolhem e se repetem.
const toHash = (token: string) => createHash('sha256').update(token).digest('hex');

const sessionExpired = () =>
  new AppError(401, 'SESSION_EXPIRED', 'A sua sessão terminou. Entre de novo.');

/** Abre uma sessão e devolve o refresh token. É a única vez que ele aparece inteiro. */
export async function createSession(
  prisma: PrismaClient | Prisma.TransactionClient,
  userId: string,
) {
  const token = randomBytes(32).toString('base64url');
  const { id } = await prisma.refreshToken.create({
    data: {
      userId,
      tokenHash: toHash(token),
      expiresAt: new Date(Date.now() + SESSION_DURATION_MS),
    },
  });
  return { id, token };
}

/**
 * Abre a sessão de quem acabou de acertar a senha. Conferir a senha demora, e nesse meio-tempo
 * ela pode ter sido trocada, ou a conta, bloqueada. Por isso, a pessoa é travada e lida de
 * novo. Sem isso, quem só sabia a senha antiga poderia continuar dentro.
 */
export async function openSession(prisma: PrismaClient, checked: User) {
  return prisma.$transaction(async (tx) => {
    await lockUser(tx, checked.id);
    const user = await tx.user.findUniqueOrThrow({ where: { id: checked.id } });
    if (user.passwordHash !== checked.passwordHash) throw invalidCredentials();
    assertNotBlocked(user);
    const { token } = await createSession(tx, user.id);
    return { user, token };
  });
}

/** Troca o refresh token por um novo. Devolve o novo e o dono da sessão. */
export async function renewSession(
  prisma: PrismaClient,
  token: string,
): Promise<{ token: string; user: User }> {
  const current = await prisma.refreshToken.findUnique({
    where: { tokenHash: toHash(token) },
    include: { user: true },
  });
  if (!current || current.expiresAt <= new Date()) throw sessionExpired();

  if (current.revokedAt) {
    // Este token já foi trocado. Se voltou muito depois, alguém tem uma cópia dele, e não
    // dá para saber quem é o dono de verdade: todas as sessões da pessoa terminam.
    const wasReplaced = current.replacedById !== null;
    const isLate = Date.now() - current.revokedAt.getTime() > SIMULTANEOUS_MS;
    if (wasReplaced && isLate) await endAllSessions(prisma, current.userId);
    throw sessionExpired();
  }

  assertNotBlocked(current.user);

  const next = await prisma.$transaction(async (tx) => {
    // A pessoa primeiro: se ela estiver trocando a senha agora, a renovação espera, e esta
    // sessão já terá terminado. Sem isso, o token novo escaparia do "sair de todos".
    await lockUser(tx, current.userId);
    // O "revokedAt: null" decide quem chegou primeiro: se duas requisições tentarem ao
    // mesmo tempo, o banco faz a segunda esperar, e ela não encontra mais nada para mudar.
    const { count } = await tx.refreshToken.updateMany({
      where: { id: current.id, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    if (count === 0) throw sessionExpired();
    const created = await createSession(tx, current.userId);
    await tx.refreshToken.update({
      where: { id: current.id },
      data: { replacedById: created.id },
    });
    return created;
  });
  return { token: next.token, user: current.user };
}

/**
 * Encerra uma sessão. Se ela não existir ou já tiver terminado, não faz nada.
 *
 * Se o token já foi trocado, quem está valendo é outro: o que entrou no lugar dele. Por isso
 * o código segue de um para o próximo, até o último.
 */
export async function endSession(prisma: PrismaClient, token: string): Promise<void> {
  let where: Prisma.RefreshTokenWhereUniqueInput | null = { tokenHash: toHash(token) };
  while (where) {
    // Primeiro encerra, depois olha quem entrou no lugar. Nesta ordem, uma renovação que
    // esteja acontecendo agora não escapa: ou ela chega tarde, ou o próximo já aparece.
    await prisma.refreshToken.updateMany({
      where: { ...where, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    const ended: { replacedById: string | null } | null = await prisma.refreshToken.findUnique({
      where,
      select: { replacedById: true },
    });
    where = ended?.replacedById ? { id: ended.replacedById } : null;
  }
}

/** Tira a pessoa de todos os aparelhos. */
export async function endAllSessions(
  prisma: PrismaClient | Prisma.TransactionClient,
  userId: string,
): Promise<void> {
  await prisma.refreshToken.updateMany({
    where: { userId, revokedAt: null },
    data: { revokedAt: new Date() },
  });
}
