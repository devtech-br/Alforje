import { z } from 'zod';
import type { RouteDoc } from '../docs/route-doc.ts';

const health = z.strictObject({
  status: z.enum(['ok', 'error']),
  database: z.enum(['up', 'down']),
});

export const healthDocs: RouteDoc[] = [
  {
    method: 'get',
    path: '/health',
    tag: 'Sistema',
    summary: 'Diz se a API e o banco estão de pé',
    description: 'Fica fora do `/api/v1`. É a única rota que não usa o formato comum de erro.',
    success: {
      200: { description: 'Tudo de pé.', body: health },
      503: { description: 'O banco não respondeu.', body: health },
    },
  },
];
