import { z } from 'zod';
import { wholeNumber } from '../validation/number.ts';
import { requiredText, shortText } from '../validation/text.ts';

export const menuCategorySchema = z.object({
  name: requiredText({ label: 'O nome', missing: 'Informe o nome da categoria.', max: 60 }),
  // Sem posição, a categoria nova vai para o fim, e a que já existe fica onde está.
  position: wholeNumber({ label: 'A posição', min: 0, max: 999 }).optional(),
});

export type MenuCategoryInput = z.infer<typeof menuCategorySchema>;

export const menuItemSchema = z.object({
  menuCategoryId: z.uuid('Escolha uma categoria do seu cardápio.'),
  name: requiredText({ label: 'O nome', missing: 'Informe o nome do item.', max: 80 }),
  description: shortText({
    label: 'A descrição',
    missing: 'A descrição precisa ser um texto.',
    max: 300,
  }).default(''),
  priceCents: wholeNumber({ label: 'O preço, em centavos,', min: 1, max: 1_000_000 }),
  isAvailable: z.boolean('Use true ou false.').default(true),
});

export type MenuItemInput = z.infer<typeof menuItemSchema>;
