// As regras dos endereços:
//   - cada pessoa tem até 5;
//   - quem tem algum endereço tem sempre exatamente um padrão;
//   - ninguém vê nem muda o endereço de outra pessoa.
import { lockUser } from '../access/lock-user.ts';
import { findPlace } from '../city/find-place.ts';
import type { PrismaClient } from '../db/prisma.ts';
import { AppError } from '../errors/app-error.ts';
import type { Prisma } from '../generated/prisma/client.ts';
import { isId } from '../validation/id.ts';
import type { AddressInput } from './address.schemas.ts';

const MAX_ADDRESSES = 5;

/** O que sai da API. A posição no mapa fica de fora: só os cálculos de entrega usam. */
const publicFields = {
  id: true,
  district: { select: { id: true, name: true } },
  street: true,
  number: true,
  complement: true,
  isDefault: true,
} satisfies Prisma.AddressSelect;

/** O padrão primeiro, e depois por rua e número. O id desempata dois endereços iguais. */
const listOrder = [
  { isDefault: 'desc' },
  { street: 'asc' },
  { number: 'asc' },
  { id: 'asc' },
] satisfies Prisma.AddressOrderByWithRelationInput[];

export function listAddresses(prisma: PrismaClient, userId: string) {
  return prisma.address.findMany({ where: { userId }, orderBy: listOrder, select: publicFields });
}

export function createAddress(prisma: PrismaClient, userId: string, input: AddressInput) {
  return prisma.$transaction(async (tx) => {
    await lockUser(tx, userId);
    const total = await tx.address.count({ where: { userId } });
    if (total >= MAX_ADDRESSES) {
      throw new AppError(
        409,
        'ADDRESS_LIMIT_REACHED',
        `Você já tem ${MAX_ADDRESSES} endereços. Apague um para cadastrar outro.`,
      );
    }
    const place = { ...(await findPlace(tx, input)), complement: input.complement };
    const isDefault = input.isDefault || total === 0; // o primeiro é sempre o padrão
    if (isDefault) await clearDefault(tx, userId);
    return tx.address.create({ data: { ...place, userId, isDefault }, select: publicFields });
  });
}

export function replaceAddress(
  prisma: PrismaClient,
  userId: string,
  addressId: string,
  input: AddressInput,
) {
  return prisma.$transaction(async (tx) => {
    await lockUser(tx, userId);
    const current = await findOwnAddress(tx, userId, addressId);
    const place = { ...(await findPlace(tx, input)), complement: input.complement };
    // Um "false" não tira o padrão deste endereço, porque a pessoa ficaria sem nenhum.
    // Para trocar, ela marca outro.
    const isDefault = input.isDefault || current.isDefault;
    if (isDefault) await clearDefault(tx, userId);
    return tx.address.update({
      where: { id: current.id },
      data: { ...place, isDefault },
      select: publicFields,
    });
  });
}

export function deleteAddress(prisma: PrismaClient, userId: string, addressId: string) {
  return prisma.$transaction(async (tx) => {
    await lockUser(tx, userId);
    const { id, isDefault } = await findOwnAddress(tx, userId, addressId);
    await tx.address.delete({ where: { id } });
    if (!isDefault) return;

    const next = await tx.address.findFirst({ where: { userId }, orderBy: listOrder });
    if (next) await tx.address.update({ where: { id: next.id }, data: { isDefault: true } });
  });
}

/**
 * Procura pelo id E pela pessoa. O endereço de outra pessoa dá a mesma resposta de um que
 * não existe: um 403 aqui contaria que o endereço existe.
 */
export async function findOwnAddress(
  tx: Prisma.TransactionClient,
  userId: string,
  addressId: string,
) {
  const address = isId(addressId)
    ? await tx.address.findFirst({ where: { id: addressId, userId } })
    : null;
  if (!address) throw new AppError(404, 'NOT_FOUND', 'Endereço não encontrado.');
  return address;
}

async function clearDefault(tx: Prisma.TransactionClient, userId: string): Promise<void> {
  await tx.address.updateMany({ where: { userId, isDefault: true }, data: { isDefault: false } });
}
