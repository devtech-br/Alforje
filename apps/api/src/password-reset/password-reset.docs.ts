import type { RouteDoc } from '../docs/route-doc.ts';
import { forgotPasswordSchema, resetPasswordSchema } from './password-reset.schemas.ts';

const tag = 'Conta';

export const passwordResetDocs: RouteDoc[] = [
  {
    method: 'post',
    path: '/auth/forgot-password',
    tag,
    summary: 'Manda por e-mail um link para trocar a senha',
    description:
      'A resposta é igual para um e-mail sem conta. Sem o `SMTP_HOST` na configuração, a rota não existe (404).',
    body: { schema: forgotPasswordSchema, example: { email: 'cliente01@example.com' } },
    success: { 202: { description: 'Pedido recebido. O e-mail sai logo depois.' } },
    errors: { 404: ['NOT_FOUND'], 429: ['TOO_MANY_REQUESTS'] },
  },
  {
    method: 'post',
    path: '/auth/reset-password',
    tag,
    summary: 'Troca a senha com o token do link',
    description:
      'O token vale 30 minutos e uma vez só. Sem o `SMTP_HOST` na configuração, a rota não existe (404).',
    body: {
      schema: resetPasswordSchema,
      example: { token: 'COLE_O_TOKEN_DO_LINK', password: 'outra-senha-9' },
    },
    success: { 204: { description: 'Senha trocada, e todas as sessões encerradas.' } },
    errors: {
      400: ['INVALID_RESET_LINK'],
      403: ['ACCOUNT_BLOCKED'],
      404: ['NOT_FOUND'],
      429: ['TOO_MANY_REQUESTS'],
    },
  },
];
