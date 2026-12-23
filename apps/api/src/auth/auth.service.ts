// As regras de conta e login. Este arquivo não sabe nada de HTTP: quem lê a requisição e
// monta a resposta é o auth.routes.ts.
import type { PrismaClient } from '../db/prisma.ts';
import { AppError } from '../errors/app-error.ts';
import { Prisma, type User } from '../generated/prisma/client.ts';
import type { LoginInput, RegisterInput } from './auth.schemas.ts';
import { hashPassword, verifyPassword } from './password.ts';

const UNIQUE_VIOLATION = 'P2002'; // código do Prisma para "este valor já existe"

export async function registerCustomer(
  prisma: PrismaClient,
  { name, email, password }: RegisterInput,
): Promise<User> {
  const passwordHash = await hashPassword(password);
  try {
    return await prisma.user.create({ data: { name, email, passwordHash, role: 'CUSTOMER' } });
  } catch (erro) {
    // Perguntar antes se o e-mail existe não bastaria: dois cadastros iguais, no mesmo
    // instante, receberiam "não". Quem decide é o banco, que só aceita um.
    if (erro instanceof Prisma.PrismaClientKnownRequestError && erro.code === UNIQUE_VIOLATION) {
      throw new AppError(409, 'EMAIL_ALREADY_USED', 'Já existe uma conta com este e-mail.');
    }
    throw erro;
  }
}

/** Uma mensagem só para os dois casos: não conta se foi o e-mail ou a senha. */
export const invalidCredentials = () =>
  new AppError(401, 'INVALID_CREDENTIALS', 'E-mail ou senha incorretos.');

export async function checkCredentials(
  prisma: PrismaClient,
  { email, password }: LoginInput,
): Promise<User> {
  const user = await prisma.user.findUnique({ where: { email } });
  const passwordIsRight = await verifyPassword(password, user?.passwordHash ?? null);
  if (!user || !passwordIsRight) throw invalidCredentials();
  assertNotBlocked(user);
  return user;
}

export function assertNotBlocked(user: User): void {
  if (user.status === 'BLOQUEADO') {
    throw new AppError(403, 'ACCOUNT_BLOCKED', 'Esta conta está bloqueada.');
  }
}

/** Só o que pode sair da API. O hash da senha nunca passa daqui. */
export function toPublicUser({ id, name, email, role }: User) {
  return { id, name, email, role };
}
