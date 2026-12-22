// Pedaços que se repetem nas respostas de várias rotas.
import { z } from 'zod';

export const dateTime = z.iso.datetime().meta({ example: '2027-01-15T22:30:00.000Z' });

/** Dinheiro é sempre um número inteiro de centavos. */
export const cents = z.int().min(0).meta({ description: 'Em centavos.', example: 1990 });

export const idAndName = z.strictObject({ id: z.uuid(), name: z.string() });
export const nameAndSlug = z.strictObject({ name: z.string(), slug: z.string() });

export const pagination = z
  .strictObject({
    page: z.int(),
    pageSize: z.int(),
    total: z.int().meta({ description: 'Quantos itens existem, somando todas as páginas.' }),
    totalPages: z.int(),
  })
  .meta({ id: 'Pagination' });

export const errorBody = z
  .strictObject({
    error: z.strictObject({
      code: z.string().meta({ description: 'O nome do erro. Não muda.' }),
      message: z.string().meta({ description: 'A explicação para pessoas. O texto pode mudar.' }),
      details: z.array(z.strictObject({ field: z.string(), message: z.string() })).meta({
        description: 'Um item por campo com problema. Nos outros erros, vem vazio.',
      }),
    }),
  })
  .meta({ id: 'Error' });
