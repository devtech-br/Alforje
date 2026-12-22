import { z } from 'zod';
import { dateTime } from '../docs/common-schemas.ts';
import type { RouteDoc } from '../docs/route-doc.ts';
import { PaymentScenario, PaymentStatus } from '../generated/prisma/enums.ts';
import { paymentSchema } from './payment.schemas.ts';

const payment = z
  .strictObject({
    id: z.uuid(),
    status: z.enum(PaymentStatus),
    scenario: z.enum(PaymentScenario),
    createdAt: dateTime,
    settledAt: dateTime.nullable().meta({ description: 'Vem `null` enquanto está pendente.' }),
  })
  .meta({ id: 'Payment' });

const body = z.strictObject({ payment });

export const paymentDocs: RouteDoc[] = [
  {
    method: 'post',
    path: '/orders/{id}/payments',
    tag: 'Pedidos',
    access: 'CUSTOMER',
    summary: 'Tenta pagar o pedido (simulado: nenhum dinheiro existe)',
    description: 'O `scenario` escolhe o resultado. Uma recusa também responde 201.',
    headers: z.object({
      'Idempotency-Key': z
        .string()
        .regex(/^[\w-]{8,100}$/)
        .meta({
          description: 'Uma chave nova para cada tentativa. Repetir a chave não cobra de novo.',
        }),
    }),
    body: { schema: paymentSchema, example: { scenario: 'APROVAR' } },
    success: {
      201: { description: 'Tentativa criada. O resultado está no `status`.', body },
      200: { description: 'Esta chave já foi usada aqui: é a mesma tentativa.', body },
    },
    errors: {
      404: ['NOT_FOUND'],
      409: ['IDEMPOTENCY_KEY_REUSED', 'INVALID_STATUS_TRANSITION', 'PAYMENT_IN_PROGRESS'],
    },
  },
];
