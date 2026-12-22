import { AppError } from '../errors/app-error.ts';
import type { Prisma } from '../generated/prisma/client.ts';
import { addressPosition } from './address-position.ts';

type PlaceInput = { districtId: string; street: string; number: string };

/** Confere o bairro e calcula a posição no mapa. Serve para o endereço do cliente e o da loja. */
export async function findPlace(
  tx: Prisma.TransactionClient,
  { districtId, street, number }: PlaceInput,
) {
  const district = await tx.district.findUnique({ where: { id: districtId } });
  if (!district) {
    throw new AppError(422, 'VALIDATION_ERROR', 'Confira os campos enviados.', [
      { field: 'districtId', message: 'Escolha um bairro da lista.' },
    ]);
  }
  return { districtId, street, number, ...addressPosition(district, street, number) };
}
