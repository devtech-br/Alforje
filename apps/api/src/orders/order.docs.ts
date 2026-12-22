import { z } from 'zod';
import { cents, dateTime, nameAndSlug, pagination } from '../docs/common-schemas.ts';
import type { RouteDoc } from '../docs/route-doc.ts';
import {
  DeliveryStatus,
  OrderStatus,
  PaymentScenario,
  PaymentStatus,
} from '../generated/prisma/enums.ts';
import { pageSchema } from '../validation/page.ts';
import { newOrderSchema, reasonSchema } from './order.schemas.ts';

const status = z.enum(OrderStatus);
const code = z.string().meta({ description: 'Um código curto, para ditar.', example: 'K7PM2X' });

const items = z.array(
  z
    .strictObject({
      name: z.string(),
      unitPriceCents: cents,
      quantity: z.int(),
      note: z.string().nullable(),
    })
    .meta({ id: 'OrderItem' }),
);

const order = z
  .strictObject({
    id: z.uuid(),
    code,
    status,
    store: nameAndSlug,
    items,
    address: z.strictObject({
      district: z.string(),
      street: z.string(),
      number: z.string(),
      complement: z.string().nullable(),
    }),
    subtotalCents: cents,
    deliveryFeeCents: cents,
    totalCents: cents,
    etaMinutes: z.int(),
    cancelReason: z.string().nullable(),
    createdAt: dateTime,
    history: z
      .array(z.strictObject({ from: status.nullable(), to: status, at: dateTime }))
      .meta({ description: 'As mudanças de status, da mais antiga para a mais nova.' }),
    payments: z.array(
      z.strictObject({
        id: z.uuid(),
        status: z.enum(PaymentStatus),
        scenario: z.enum(PaymentScenario),
        createdAt: dateTime,
        settledAt: dateTime.nullable(),
      }),
    ),
    delivery: z
      .strictObject({ status: z.enum(DeliveryStatus), progress: z.int().min(0).max(100) })
      .nullable()
      .meta({ description: 'Existe a partir do status PRONTO.' }),
    review: z
      .strictObject({
        storeRating: z.int(),
        deliveryRating: z.int(),
        comment: z.string().nullable(),
        createdAt: dateTime,
      })
      .nullable()
      .meta({ description: 'Vem `null` se o cliente ainda não avaliou.' }),
    expectedAt: dateTime.nullable().meta({
      description: 'A previsão de chegada. Vem `null` antes do pagamento e no cancelado.',
    }),
  })
  .meta({ id: 'Order' });

const orderListItem = z
  .strictObject({
    id: z.uuid(),
    code,
    status,
    store: nameAndSlug,
    totalCents: cents,
    createdAt: dateTime,
  })
  .meta({ id: 'OrderListItem' });

const storeOrder = z
  .strictObject({
    id: z.uuid(),
    code,
    status,
    customerName: z.string(),
    items,
    subtotalCents: cents,
    deliveryFeeCents: cents,
    totalCents: cents,
    cancelReason: z.string().nullable(),
    createdAt: dateTime,
    deliveryStatus: z.enum(DeliveryStatus).nullable(),
  })
  .meta({ id: 'StoreOrder' });

const daySummary = z
  .strictObject({
    date: z.iso.date().meta({ example: '2027-01-15' }),
    orderCount: z.int(),
    revenueCents: cents,
    ratingAvg: z.number(),
    ratingCount: z.int(),
  })
  .meta({ id: 'DaySummary' });

const customer = { tag: 'Pedidos', access: 'CUSTOMER' } as const;
const orderBody = z.strictObject({ order });

const customerDocs: RouteDoc[] = [
  {
    ...customer,
    method: 'post',
    path: '/orders',
    summary: 'Fecha o pedido com o que está no carrinho',
    body: {
      schema: newOrderSchema,
      example: { addressId: '00000000-0000-4000-8000-000000000000' },
    },
    success: { 201: { description: 'Pedido criado, e carrinho vazio.', body: orderBody } },
    errors: {
      404: ['NOT_FOUND'],
      409: [
        'BELOW_MIN_ORDER',
        'CART_EMPTY',
        'CART_ITEMS_UNAVAILABLE',
        'OUT_OF_DELIVERY_AREA',
        'STORE_CLOSED',
      ],
    },
  },
  {
    ...customer,
    method: 'get',
    path: '/orders',
    summary: 'Lista os seus pedidos, do mais novo para o mais antigo',
    query: pageSchema,
    success: {
      200: {
        description: 'Uma página da lista.',
        body: z.strictObject({ orders: z.array(orderListItem), pagination }),
      },
    },
  },
  {
    ...customer,
    method: 'get',
    path: '/orders/{id}',
    summary: 'Mostra o pedido, com o histórico e a previsão de chegada',
    success: { 200: { description: 'O pedido.', body: orderBody } },
    errors: { 404: ['NOT_FOUND'] },
  },
  {
    ...customer,
    method: 'post',
    path: '/orders/{id}/cancel',
    summary: 'Cancela o pedido, até a loja aceitar',
    success: { 200: { description: 'O pedido cancelado.', body: orderBody } },
    errors: { 404: ['NOT_FOUND'], 409: ['INVALID_STATUS_TRANSITION', 'PAYMENT_IN_PROGRESS'] },
  },
];

const owner = { tag: 'Loja: pedidos', access: 'STORE_OWNER' } as const;
const change = {
  ...owner,
  method: 'post' as const,
  success: {
    200: { description: 'O pedido como ficou.', body: z.strictObject({ order: storeOrder }) },
  },
  errors: { 404: ['NOT_FOUND'], 409: ['INVALID_STATUS_TRANSITION'] },
};
const reason = { schema: reasonSchema, example: { reason: 'acabou o queijo' } };

const storeDocs: RouteDoc[] = [
  {
    ...owner,
    method: 'get',
    path: '/store-orders',
    summary: 'Mostra os pedidos pagos que ainda estão na loja',
    success: {
      200: {
        description: 'Do mais antigo para o mais novo.',
        body: z.strictObject({ orders: z.array(storeOrder) }),
      },
    },
    errors: { 404: ['NOT_FOUND'] },
  },
  {
    ...owner,
    method: 'get',
    path: '/store-orders/summary',
    summary: 'Mostra o resumo de hoje, no dia de Brasília',
    success: {
      200: { description: 'O resumo.', body: z.strictObject({ summary: daySummary }) },
    },
    errors: { 404: ['NOT_FOUND'] },
  },
  { ...change, path: '/store-orders/{id}/accept', summary: 'Aceita: PAGO → ACEITO' },
  {
    ...change,
    path: '/store-orders/{id}/reject',
    summary: 'Recusa, com o motivo: PAGO → CANCELADO',
    body: reason,
  },
  {
    ...change,
    path: '/store-orders/{id}/preparing',
    summary: 'Começa o preparo: ACEITO → EM_PREPARO',
  },
  {
    ...change,
    path: '/store-orders/{id}/ready',
    summary: 'Termina o preparo: EM_PREPARO → PRONTO',
  },
  {
    ...change,
    path: '/store-orders/{id}/cancel',
    summary: 'Cancela depois do aceite, com o motivo',
    body: reason,
  },
];

export const orderDocs: RouteDoc[] = [...customerDocs, ...storeDocs];
