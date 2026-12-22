import { z } from 'zod';
import { cents } from '../docs/common-schemas.ts';
import type { RouteDoc } from '../docs/route-doc.ts';
import { DeliveryStatus } from '../generated/prisma/enums.ts';
import { availabilitySchema } from './delivery.schemas.ts';

const store = z.strictObject({
  name: z.string(),
  street: z.string(),
  number: z.string(),
  district: z.string(),
});

const delivery = z
  .strictObject({
    orderId: z.uuid(),
    code: z.string(),
    status: z.enum(DeliveryStatus),
    progress: z.int().min(0).max(100),
    feeCents: cents,
    store,
    customer: z.strictObject({
      name: z.string(),
      address: z.strictObject({
        district: z.string(),
        street: z.string(),
        number: z.string(),
        complement: z.string().nullable(),
      }),
    }),
  })
  .meta({ id: 'Delivery' });

const offer = z
  .strictObject({
    orderId: z.uuid(),
    code: z.string(),
    feeCents: cents,
    store,
    customerDistrict: z.string(),
  })
  .meta({ id: 'DeliveryOffer' });

const courier = { tag: 'Entregador', access: 'COURIER' } as const;
const change = {
  ...courier,
  method: 'post' as const,
  success: {
    200: { description: 'A entrega como ficou.', body: z.strictObject({ delivery }) },
  },
  errors: { 404: ['NOT_FOUND'], 409: ['INVALID_STATUS_TRANSITION'] },
};

export const deliveryDocs: RouteDoc[] = [
  {
    ...courier,
    method: 'put',
    path: '/courier/availability',
    summary: 'Fica disponível ou não para entregas',
    body: { schema: availabilitySchema, example: { isAvailable: true } },
    success: {
      200: {
        description: 'Como ficou.',
        body: z.strictObject({ isAvailable: z.boolean() }),
      },
    },
  },
  {
    ...courier,
    method: 'get',
    path: '/courier/available-orders',
    summary: 'Mostra a sua entrega de agora e os pedidos prontos',
    success: {
      200: {
        description: 'Indisponível, a lista de pedidos vem vazia.',
        body: z.strictObject({
          isAvailable: z.boolean(),
          currentDelivery: delivery.nullable(),
          orders: z.array(offer),
        }),
      },
    },
  },
  {
    ...change,
    path: '/courier/deliveries/{orderId}/accept',
    summary: 'Aceita a entrega',
    errors: {
      404: ['NOT_FOUND'],
      409: ['COURIER_BUSY', 'COURIER_UNAVAILABLE', 'DELIVERY_ALREADY_TAKEN'],
    },
  },
  {
    ...change,
    path: '/courier/deliveries/{orderId}/picked-up',
    summary: 'Marca "retirei": o pedido vira A_CAMINHO',
  },
  {
    ...change,
    path: '/courier/deliveries/{orderId}/advance',
    summary: 'Simula o caminho: anda 25% a cada chamada',
  },
  {
    ...change,
    path: '/courier/deliveries/{orderId}/delivered',
    summary: 'Marca "entreguei": o pedido vira ENTREGUE',
  },
];
