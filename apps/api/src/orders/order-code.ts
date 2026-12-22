import { randomInt } from 'node:crypto';
import type { Prisma } from '../generated/prisma/client.ts';

const LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // sem I, O, 0 e 1, que confundem
const LENGTH = 6;

/** Sorteia um código curto que nenhum pedido usa. São mais de 1 bilhão de combinações. */
export async function newOrderCode(tx: Prisma.TransactionClient): Promise<string> {
  for (;;) {
    const code = Array.from({ length: LENGTH }, () => LETTERS[randomInt(LETTERS.length)]).join('');
    if (!(await tx.order.findUnique({ where: { code }, select: { id: true } }))) return code;
  }
}
