import type { Prisma } from '../generated/prisma/client.ts';
import { unauthenticated } from './guards.ts';

/**
 * Faz as mudanças de uma pessoa acontecerem uma de cada vez. Sem isso, dois cliques juntos
 * leriam os mesmos dados antes de qualquer um gravar, e os dois passariam pela conferência.
 * O FOR UPDATE trava a linha da pessoa até o fim da transação: quem chega depois espera.
 */
export async function lockUser(tx: Prisma.TransactionClient, userId: string): Promise<void> {
  const rows = await tx.$queryRaw<unknown[]>`
    SELECT id FROM users WHERE id = ${userId}::uuid FOR UPDATE`;
  if (rows.length === 0) throw unauthenticated(); // a conta foi apagada depois do login
}
