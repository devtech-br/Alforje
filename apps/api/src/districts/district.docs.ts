import { z } from 'zod';
import { idAndName } from '../docs/common-schemas.ts';
import type { RouteDoc } from '../docs/route-doc.ts';

export const districtDocs: RouteDoc[] = [
  {
    method: 'get',
    path: '/districts',
    tag: 'Endereços',
    summary: 'Lista os bairros da cidade',
    success: {
      200: {
        description: 'Em ordem alfabética.',
        body: z.strictObject({ districts: z.array(idAndName) }),
      },
    },
  },
];
