import { z } from 'zod';
import { wholeNumber } from '../validation/number.ts';
import { shortText } from '../validation/text.ts';

const NOT_A_TEXT = 'O comentário precisa ser um texto.';

export const reviewSchema = z.object({
  storeRating: wholeNumber({ label: 'A nota da loja', min: 1, max: 5 }),
  deliveryRating: wholeNumber({ label: 'A nota da entrega', min: 1, max: 5 }),
  comment: z
    .string(NOT_A_TEXT)
    // O comentário aparece numa linha só: as quebras de linha viram espaços.
    .transform((text) => text.replace(/\s+/g, ' '))
    .pipe(shortText({ label: 'O comentário', missing: NOT_A_TEXT, max: 500 }))
    .nullish()
    .transform((text) => text || null) // sem comentário, o banco guarda null, nunca ""
    .meta({ description: 'Opcional, com até 500 caracteres.' }),
});

export type ReviewInput = z.infer<typeof reviewSchema>;
