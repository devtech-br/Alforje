import { z } from 'zod';
import { wholeNumber } from '../validation/number.ts';
import { shortText } from '../validation/text.ts';

/** O que pode vir depois do "?" em GET /cart. */
export const cartQuerySchema = z.object({
  addressId: z.uuid('Escolha um dos seus endereços.').optional(),
});

export const cartItemSchema = z.object({
  quantity: wholeNumber({ label: 'A quantidade', min: 1, max: 20 }),
  note: shortText({
    label: 'A observação',
    missing: 'A observação precisa ser um texto.',
    max: 140,
  })
    .nullish()
    .transform((text) => text || null), // sem observação, o banco guarda null, nunca ""
});

export type CartItemInput = z.infer<typeof cartItemSchema>;
