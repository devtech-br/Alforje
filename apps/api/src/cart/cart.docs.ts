import { z } from 'zod';
import { cents } from '../docs/common-schemas.ts';
import type { RouteDoc } from '../docs/route-doc.ts';
import { cartItemSchema, cartQuerySchema } from './cart.schemas.ts';

const cart = z
  .strictObject({
    store: z
      .strictObject({
        id: z.uuid(),
        name: z.string(),
        slug: z.string(),
        minOrderCents: cents,
        isOpen: z.boolean(),
      })
      .nullable()
      .meta({ description: 'Vem `null` com o carrinho vazio.' }),
    items: z.array(
      z.strictObject({
        menuItemId: z.uuid(),
        name: z.string(),
        photoUrl: z.string().nullable(),
        unitPriceCents: cents,
        quantity: z.int(),
        note: z.string().nullable(),
        totalCents: cents,
      }),
    ),
    removedItems: z
      .array(z.strictObject({ menuItemId: z.uuid(), name: z.string() }))
      .meta({ description: 'Os itens que ficaram indisponíveis e saíram agora.' }),
    subtotalCents: cents,
    delivery: z
      .strictObject({
        addressId: z.uuid(),
        isInsideRadius: z.boolean(),
        feeCents: cents.nullable(),
        etaMinutes: z.int().nullable(),
      })
      .nullable()
      .meta({ description: 'Vem `null` sem um endereço.' }),
    totalCents: cents.nullable().meta({
      description: 'Em centavos. Vem `null` enquanto não dá para saber a taxa.',
    }),
  })
  .meta({ id: 'Cart' });

const body = z.strictObject({ cart });
const tag = 'Carrinho';
const access = 'CUSTOMER';

export const cartDocs: RouteDoc[] = [
  {
    method: 'get',
    path: '/cart',
    tag,
    access,
    summary: 'Mostra o carrinho, com subtotal, taxa e total',
    description: 'Sem o `addressId`, a taxa usa o seu endereço padrão.',
    query: cartQuerySchema,
    success: { 200: { description: 'O carrinho.', body } },
    errors: { 404: ['NOT_FOUND'] },
  },
  {
    method: 'put',
    path: '/cart/items/{menuItemId}',
    tag,
    access,
    summary: 'Põe o item no carrinho ou troca a quantidade e a observação',
    body: { schema: cartItemSchema, example: { quantity: 2, note: 'sem cebola' } },
    success: { 200: { description: 'O carrinho como ficou.', body } },
    errors: {
      404: ['NOT_FOUND'],
      409: ['CART_FROM_ANOTHER_STORE', 'CART_FULL', 'MENU_ITEM_UNAVAILABLE'],
    },
  },
  {
    method: 'delete',
    path: '/cart/items/{menuItemId}',
    tag,
    access,
    summary: 'Tira o item do carrinho',
    success: { 200: { description: 'O carrinho como ficou.', body } },
  },
  {
    method: 'delete',
    path: '/cart',
    tag,
    access,
    summary: 'Esvazia o carrinho',
    success: { 204: { description: 'Carrinho vazio.' } },
  },
];
