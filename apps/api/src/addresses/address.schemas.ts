import { z } from 'zod';
import { requiredText, shortText } from '../validation/text.ts';

// O mesmo schema serve para criar e para trocar: nos dois, o endereço vem inteiro.
// A posição no mapa (x e y) não entra: quem calcula é a API.
export const addressSchema = z.object({
  districtId: z.uuid('Escolha um bairro da lista.'),
  street: requiredText({ label: 'A rua', missing: 'Informe a rua.', max: 120 }),
  // É texto, e não número, por causa de endereços como "10A" e "S/N".
  number: requiredText({ label: 'O número', missing: 'Informe o número.', max: 20 }),
  complement: shortText({
    label: 'O complemento',
    missing: 'O complemento precisa ser um texto.',
    max: 80,
  })
    .nullish()
    .transform((text) => text || null), // sem complemento, o banco guarda null, nunca ""
  isDefault: z.boolean('Use true ou false.').default(false),
});

export type AddressInput = z.infer<typeof addressSchema>;
