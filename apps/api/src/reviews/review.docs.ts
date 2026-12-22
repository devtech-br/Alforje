import { z } from 'zod';
import { dateTime, pagination } from '../docs/common-schemas.ts';
import type { RouteDoc } from '../docs/route-doc.ts';
import { pageSchema } from '../validation/page.ts';
import { reviewSchema } from './review.schemas.ts';

const rating = z.int().min(1).max(5);

const review = z
  .strictObject({
    id: z.uuid(),
    storeRating: rating,
    deliveryRating: rating,
    comment: z.string().nullable(),
    createdAt: dateTime,
  })
  .meta({ id: 'Review' });

const publicReview = z
  .strictObject({
    id: z.uuid(),
    customerFirstName: z.string(),
    storeRating: rating,
    comment: z.string().nullable(),
    createdAt: dateTime,
  })
  .meta({ id: 'PublicReview' });

const tag = 'Avaliações';

export const reviewDocs: RouteDoc[] = [
  {
    method: 'post',
    path: '/orders/{id}/review',
    tag,
    access: 'CUSTOMER',
    summary: 'Avalia um pedido entregue',
    description: 'Uma vez por pedido, até o fim do sétimo dia depois da entrega.',
    body: {
      schema: reviewSchema,
      example: { storeRating: 5, deliveryRating: 4, comment: 'Chegou quentinho.' },
    },
    success: { 201: { description: 'Avaliação criada.', body: z.strictObject({ review }) } },
    errors: {
      404: ['NOT_FOUND'],
      409: ['ORDER_ALREADY_REVIEWED', 'ORDER_NOT_DELIVERED', 'REVIEW_DEADLINE_PASSED'],
    },
  },
  {
    method: 'get',
    path: '/stores/{slug}/reviews',
    tag,
    summary: 'Lista as avaliações da loja, da mais nova para a mais antiga',
    query: pageSchema,
    success: {
      200: {
        description: 'Uma página da lista.',
        body: z.strictObject({ reviews: z.array(publicReview), pagination }),
      },
    },
    errors: { 404: ['NOT_FOUND'] },
  },
];
