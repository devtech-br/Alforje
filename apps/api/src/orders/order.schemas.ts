import { z } from 'zod';
import { wholeNumberFromUrl } from '../validation/number.ts';
import { requiredText } from '../validation/text.ts';

// Só o endereço vem de fora. Os itens e os preços a API lê do carrinho e do cardápio: se
// viessem do site, qualquer um poderia mandar "preço: 1 centavo".
export const newOrderSchema = z.object({
  addressId: z.uuid('Escolha um dos seus endereços.'),
});

export const orderListSchema = z.object({
  page: wholeNumberFromUrl({ label: 'A página', min: 1, max: 1_000_000 }).default(1),
  pageSize: wholeNumberFromUrl({ label: 'O tamanho da página', min: 1, max: 50 }).default(20),
});

export type OrderListInput = z.infer<typeof orderListSchema>;

/** A loja sempre explica por que recusou ou cancelou. */
export const reasonSchema = z.object({
  reason: requiredText({ label: 'O motivo', missing: 'Informe o motivo.', max: 200 }),
});
