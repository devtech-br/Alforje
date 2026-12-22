import type { RouteDoc } from '../docs/route-doc.ts';

export const imageDocs: RouteDoc[] = [
  {
    method: 'get',
    path: '/images/{name}',
    tag: 'Lojas',
    summary: 'Mostra uma imagem',
    description: 'O endereço pronto vem no `logoUrl` da loja e no `photoUrl` do item.',
    success: { 200: { description: 'A imagem, em WebP.', body: 'image' } },
    errors: { 404: ['NOT_FOUND'] },
  },
];
