import { z } from 'zod';
import { StoreCategory } from '../generated/prisma/enums.ts';
import { wholeNumber, wholeNumberFromUrl } from '../validation/number.ts';
import { requiredText, shortText } from '../validation/text.ts';
import { hasOverlap } from './opening-hours.ts';

const category = z.enum(StoreCategory, 'Escolha uma categoria da lista.');

/** O que pode vir depois do "?" em GET /stores. Tudo é opcional. */
export const storeListSchema = z.object({
  addressId: z.uuid('Escolha um dos seus endereços.').optional(),
  category: category.optional(),
  search: shortText({ label: 'A busca', missing: 'Escreva um texto só.', max: 80 }).default(''),
  page: wholeNumberFromUrl({ label: 'A página', min: 1, max: 1_000_000 }).default(1),
  pageSize: wholeNumberFromUrl({ label: 'O tamanho da página', min: 1, max: 50 }).default(20),
});

export type StoreListInput = z.infer<typeof storeListSchema>;

const time = z.string('Informe a hora.').regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Use o formato HH:MM.');

const shiftSchema = z
  .object({
    weekday: wholeNumber({ label: 'O dia da semana', min: 0, max: 6 }), // 0 = domingo
    opensAt: time,
    closesAt: time,
  })
  .refine(({ opensAt, closesAt }) => opensAt !== closesAt, {
    path: ['closesAt'],
    message: 'A loja precisa fechar numa hora diferente da que abre.',
  });

// O status, a nota e o slug não entram: o lojista não aprova a própria loja nem escolhe a
// nota, e o endereço da página não muda, para os links antigos continuarem funcionando.
export const myStoreSchema = z.object({
  name: requiredText({ label: 'O nome', missing: 'Informe o nome da loja.', max: 80 }),
  category,
  districtId: z.uuid('Escolha um bairro da lista.'),
  street: requiredText({ label: 'A rua', missing: 'Informe a rua.', max: 120 }),
  number: requiredText({ label: 'O número', missing: 'Informe o número.', max: 20 }),
  deliveryRadiusKm: wholeNumber({ label: 'O raio de entrega, em km,', min: 1, max: 20 }),
  minOrderCents: wholeNumber({ label: 'O pedido mínimo, em centavos,', min: 0, max: 100_000 }),
  avgPrepMinutes: wholeNumber({ label: 'O tempo de preparo, em minutos,', min: 1, max: 240 }),
  openingHours: z
    .array(shiftSchema, 'Informe os horários. Uma lista vazia deixa a loja fechada.')
    // abort: com turnos demais, nem vale a pena procurar os que se misturam.
    .max(21, { message: 'Use até 21 turnos por semana.', abort: true })
    .refine((shifts) => !hasOverlap(shifts), 'Há turnos no mesmo horário. Separe um do outro.'),
});

export type MyStoreInput = z.infer<typeof myStoreSchema>;
