import { z } from 'zod';
import { cents, idAndName, pagination } from '../docs/common-schemas.ts';
import type { RouteDoc } from '../docs/route-doc.ts';
import { StoreCategory, StoreStatus } from '../generated/prisma/enums.ts';
import { myStoreSchema, storeListSchema } from './store.schemas.ts';

const ratingAvg = z.number().min(0).max(5).meta({
  description: 'A média das notas. Vale 0 enquanto o `ratingCount` for 0.',
});

const storeListItem = z
  .strictObject({
    id: z.uuid(),
    name: z.string(),
    slug: z.string(),
    category: z.enum(StoreCategory),
    logoUrl: z.string().nullable(),
    district: idAndName,
    minOrderCents: cents,
    ratingAvg,
    ratingCount: z.int(),
    isOpen: z.boolean(),
    delivery: z
      .strictObject({ feeCents: cents, etaMinutes: z.int() })
      .nullable()
      .meta({ description: 'Vem `null` quando nenhum endereço foi escolhido.' }),
  })
  .meta({ id: 'StoreListItem' });

const store = z
  .strictObject({
    id: z.uuid(),
    name: z.string(),
    slug: z.string(),
    category: z.enum(StoreCategory),
    logoUrl: z.string().nullable(),
    district: idAndName,
    street: z.string(),
    number: z.string(),
    deliveryRadiusKm: z.int(),
    minOrderCents: cents,
    avgPrepMinutes: z.int(),
    ratingAvg,
    ratingCount: z.int(),
    openingHours: z.array(
      z.strictObject({
        weekday: z.int().min(0).max(6).meta({ description: '0 é domingo.' }),
        opensAt: z.string().meta({ example: '18:00' }),
        closesAt: z.string().meta({ example: '02:00' }),
      }),
    ),
    isOpen: z.boolean(),
  })
  .meta({ id: 'Store' });

const myStore = store.extend({ status: z.enum(StoreStatus) }).meta({ id: 'MyStore' });
const myStoreBody = z.strictObject({ store: myStore });

const myStoreAccess = { tag: 'Loja: dados e cardápio', access: 'STORE_OWNER' } as const;

export const storeDocs: RouteDoc[] = [
  {
    method: 'get',
    path: '/stores',
    tag: 'Lojas',
    access: 'OPTIONAL',
    summary: 'Lista as lojas: abertas primeiro, depois a melhor nota e o nome',
    description: 'Só o filtro `addressId` exige login de cliente.',
    query: storeListSchema,
    success: {
      200: {
        description: 'Uma página da lista.',
        body: z.strictObject({ stores: z.array(storeListItem), pagination }),
      },
    },
    errors: { 404: ['NOT_FOUND'] },
  },
  {
    method: 'get',
    path: '/stores/{slug}',
    tag: 'Lojas',
    summary: 'Mostra uma loja, com os horários',
    success: { 200: { description: 'A loja.', body: z.strictObject({ store }) } },
    errors: { 404: ['NOT_FOUND'] },
  },
  {
    ...myStoreAccess,
    method: 'get',
    path: '/my-store',
    summary: 'Mostra a sua loja',
    success: { 200: { description: 'A loja, com o status.', body: myStoreBody } },
    errors: { 404: ['NOT_FOUND'] },
  },
  {
    ...myStoreAccess,
    method: 'put',
    path: '/my-store',
    summary: 'Troca os dados e os horários da loja',
    body: {
      schema: myStoreSchema,
      example: {
        name: 'Pastel do Zé',
        category: 'PASTEL',
        districtId: '00000000-0000-4000-8000-000000000000',
        street: 'Rua da Feira',
        number: '25',
        deliveryRadiusKm: 5,
        minOrderCents: 2000,
        avgPrepMinutes: 25,
        openingHours: [{ weekday: 5, opensAt: '18:00', closesAt: '02:00' }],
      },
    },
    success: { 200: { description: 'A loja como ficou.', body: myStoreBody } },
    errors: { 404: ['NOT_FOUND'] },
  },
  {
    ...myStoreAccess,
    method: 'post',
    path: '/my-store/logo',
    summary: 'Põe ou troca o logo da loja',
    body: 'image',
    success: { 200: { description: 'A loja, com o logo novo.', body: myStoreBody } },
    errors: { 404: ['NOT_FOUND'], 422: ['INVALID_IMAGE'] },
  },
];
