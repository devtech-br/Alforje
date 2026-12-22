import { z } from 'zod';
import { idAndName } from '../docs/common-schemas.ts';
import type { RouteDoc } from '../docs/route-doc.ts';
import { addressSchema } from './address.schemas.ts';

const address = z
  .strictObject({
    id: z.uuid(),
    district: idAndName,
    street: z.string(),
    number: z.string(),
    complement: z.string().nullable(),
    isDefault: z.boolean(),
  })
  .meta({ id: 'Address' });

const tag = 'Endereços';
const access = 'CUSTOMER';
const body = {
  schema: addressSchema,
  example: {
    districtId: '00000000-0000-4000-8000-000000000000',
    street: 'Rua das Flores',
    number: '10',
    complement: 'Casa 2',
    isDefault: true,
  },
};

export const addressDocs: RouteDoc[] = [
  {
    method: 'get',
    path: '/me/addresses',
    tag,
    access,
    summary: 'Lista os seus endereços',
    success: {
      200: {
        description: 'O padrão vem primeiro.',
        body: z.strictObject({ addresses: z.array(address) }),
      },
    },
  },
  {
    method: 'post',
    path: '/me/addresses',
    tag,
    access,
    summary: 'Cria um endereço',
    body,
    success: { 201: { description: 'Endereço criado.', body: z.strictObject({ address }) } },
    errors: { 409: ['ADDRESS_LIMIT_REACHED'] },
  },
  {
    method: 'put',
    path: '/me/addresses/{id}',
    tag,
    access,
    summary: 'Troca o endereço inteiro',
    body,
    success: { 200: { description: 'Endereço trocado.', body: z.strictObject({ address }) } },
    errors: { 404: ['NOT_FOUND'] },
  },
  {
    method: 'delete',
    path: '/me/addresses/{id}',
    tag,
    access,
    summary: 'Apaga o endereço',
    success: { 204: { description: 'Endereço apagado.' } },
    errors: { 404: ['NOT_FOUND'] },
  },
];
