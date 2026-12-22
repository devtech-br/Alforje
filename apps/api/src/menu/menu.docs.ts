import { z } from 'zod';
import { cents } from '../docs/common-schemas.ts';
import type { RouteDoc } from '../docs/route-doc.ts';
import { menuCategorySchema, menuItemSchema } from './menu.schemas.ts';

const item = z
  .strictObject({
    id: z.uuid(),
    menuCategoryId: z.uuid(),
    name: z.string(),
    description: z.string(),
    priceCents: cents,
    photoUrl: z.string().nullable(),
    isAvailable: z.boolean(),
  })
  .meta({ id: 'MenuItem' });

const category = z
  .strictObject({ id: z.uuid(), name: z.string(), position: z.int() })
  .meta({ id: 'MenuCategory' });

const menu = z.strictObject({
  categories: z.array(
    category.extend({ items: z.array(item) }).meta({ id: 'MenuCategoryWithItems' }),
  ),
});
const categoryBody = z.strictObject({ category });
const itemBody = z.strictObject({ item });

const mine = { tag: 'Loja: dados e cardápio', access: 'STORE_OWNER' } as const;
const categoryInput = { schema: menuCategorySchema, example: { name: 'Bebidas', position: 2 } };
const itemInput = {
  schema: menuItemSchema,
  example: {
    menuCategoryId: '00000000-0000-4000-8000-000000000000',
    name: 'Pastel de queijo',
    description: 'Feito na hora.',
    priceCents: 1250,
    isAvailable: true,
  },
};

export const menuDocs: RouteDoc[] = [
  {
    method: 'get',
    path: '/stores/{slug}/menu',
    tag: 'Lojas',
    summary: 'Mostra o cardápio, com os itens indisponíveis marcados',
    success: { 200: { description: 'As categorias que têm itens.', body: menu } },
    errors: { 404: ['NOT_FOUND'] },
  },
  {
    ...mine,
    method: 'get',
    path: '/my-store/menu/categories',
    summary: 'Mostra o seu cardápio, com as categorias vazias',
    success: { 200: { description: 'Todas as categorias.', body: menu } },
    errors: { 404: ['NOT_FOUND'] },
  },
  {
    ...mine,
    method: 'post',
    path: '/my-store/menu/categories',
    summary: 'Cria uma categoria',
    description: 'Sem a `position`, ela vai para o fim da lista.',
    body: categoryInput,
    success: { 201: { description: 'Categoria criada.', body: categoryBody } },
    errors: { 404: ['NOT_FOUND'], 409: ['MENU_CATEGORY_NAME_TAKEN'] },
  },
  {
    ...mine,
    method: 'put',
    path: '/my-store/menu/categories/{id}',
    summary: 'Troca o nome e a posição da categoria',
    body: categoryInput,
    success: { 200: { description: 'A categoria como ficou.', body: categoryBody } },
    errors: { 404: ['NOT_FOUND'], 409: ['MENU_CATEGORY_NAME_TAKEN'] },
  },
  {
    ...mine,
    method: 'delete',
    path: '/my-store/menu/categories/{id}',
    summary: 'Apaga a categoria, se ela estiver vazia',
    success: { 204: { description: 'Categoria apagada.' } },
    errors: { 404: ['NOT_FOUND'], 409: ['MENU_CATEGORY_NOT_EMPTY'] },
  },
  {
    ...mine,
    method: 'post',
    path: '/my-store/menu/items',
    summary: 'Cria um item',
    body: itemInput,
    success: { 201: { description: 'Item criado.', body: itemBody } },
    errors: { 404: ['NOT_FOUND'] },
  },
  {
    ...mine,
    method: 'put',
    path: '/my-store/menu/items/{id}',
    summary: 'Troca o item inteiro',
    body: itemInput,
    success: { 200: { description: 'O item como ficou.', body: itemBody } },
    errors: { 404: ['NOT_FOUND'] },
  },
  {
    ...mine,
    method: 'delete',
    path: '/my-store/menu/items/{id}',
    summary: 'Apaga o item',
    success: { 204: { description: 'Item apagado.' } },
    errors: { 404: ['NOT_FOUND'] },
  },
  {
    ...mine,
    method: 'post',
    path: '/my-store/menu/items/{id}/photo',
    summary: 'Põe ou troca a foto do item',
    body: 'image',
    success: { 200: { description: 'O item, com a foto nova.', body: itemBody } },
    errors: { 404: ['NOT_FOUND'], 422: ['INVALID_IMAGE'] },
  },
];
