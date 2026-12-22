// O que o administrador muda: o status das lojas e o das pessoas.
import { endAllSessions } from '../auth/sessions.ts';
import type { PrismaClient } from '../db/prisma.ts';
import { AppError } from '../errors/app-error.ts';
import type { Prisma } from '../generated/prisma/client.ts';
import type { StoreStatus, UserStatus } from '../generated/prisma/enums.ts';
import { isId } from '../validation/id.ts';

const STORE_ACTIONS = {
  approve: { from: 'PENDENTE', to: 'ATIVA' },
  block: { from: 'ATIVA', to: 'BLOQUEADA' },
  unblock: { from: 'BLOQUEADA', to: 'ATIVA' },
} satisfies Record<string, { from: StoreStatus; to: StoreStatus }>;

const storeFields = { id: true, name: true, slug: true, status: true } satisfies Prisma.StoreSelect;

const userFields = {
  id: true,
  name: true,
  email: true,
  role: true,
  status: true,
} satisfies Prisma.UserSelect;

/** Uma loja bloqueada some para os clientes. Os pedidos que ela já tem seguem até o fim. */
export function changeStoreStatus(
  prisma: PrismaClient,
  id: string,
  action: keyof typeof STORE_ACTIONS,
) {
  const { from, to } = STORE_ACTIONS[action];
  return prisma.$transaction(async (tx) => {
    // O "status: from" faz a conferência e a mudança num passo só: de dois cliques juntos,
    // o banco deixa um passar, e o outro não encontra mais a loja no status de antes.
    const { count } = isId(id)
      ? await tx.store.updateMany({ where: { id, status: from }, data: { status: to } })
      : { count: 0 };
    const store = isId(id)
      ? await tx.store.findUnique({ where: { id }, select: storeFields })
      : null;
    if (!store) throw new AppError(404, 'NOT_FOUND', 'Loja não encontrada.');
    if (count === 0) throw wrongStatus(store.status);
    return store;
  });
}

/** Bloqueia a pessoa e a tira de todos os aparelhos. */
export function blockUser(prisma: PrismaClient, id: string) {
  return prisma.$transaction(async (tx) => {
    const { role } = await findUser(tx, id);
    // Sem esta regra, um clique errado poderia deixar o app sem ninguém para desfazer.
    if (role === 'ADMIN') {
      throw new AppError(409, 'CANNOT_BLOCK_ADMIN', 'Um administrador não pode ser bloqueado.');
    }
    const user = await changeUserStatus(tx, id, 'ATIVO', 'BLOQUEADO');
    await endAllSessions(tx, id);
    return user;
  });
}

export function unblockUser(prisma: PrismaClient, id: string) {
  return prisma.$transaction(async (tx) => {
    await findUser(tx, id);
    return changeUserStatus(tx, id, 'BLOQUEADO', 'ATIVO');
  });
}

async function changeUserStatus(
  tx: Prisma.TransactionClient,
  id: string,
  from: UserStatus,
  to: UserStatus,
) {
  const { count } = await tx.user.updateMany({ where: { id, status: from }, data: { status: to } });
  const user = await findUser(tx, id);
  if (count === 0) throw wrongStatus(user.status);
  return user;
}

async function findUser(tx: Prisma.TransactionClient, id: string) {
  const user = isId(id) ? await tx.user.findUnique({ where: { id }, select: userFields }) : null;
  if (!user) throw new AppError(404, 'NOT_FOUND', 'Pessoa não encontrada.');
  return user;
}

const wrongStatus = (current: StoreStatus | UserStatus) =>
  new AppError(409, 'INVALID_STATUS_TRANSITION', `Não dá para fazer isto com o status ${current}.`);
