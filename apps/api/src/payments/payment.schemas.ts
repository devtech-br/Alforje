import type { Request } from 'express';
import { z } from 'zod';
import { AppError } from '../errors/app-error.ts';
import { PaymentScenario } from '../generated/prisma/enums.ts';

// Só o cenário. Não existe, e nunca vai existir, um campo para número de cartão.
export const paymentSchema = z.object({
  scenario: z.enum(PaymentScenario, 'Escolha APROVAR, RECUSAR, DEMORAR ou ERRO.'),
});

const KEY_HEADER = 'Idempotency-Key';

/**
 * A chave que o site cria para cada tentativa, como um UUID. Vai no cabeçalho, e não no
 * corpo, porque é assim que os serviços de pagamento de verdade fazem.
 */
export function readIdempotencyKey(req: Request): string {
  const key = req.get(KEY_HEADER) ?? '';
  if (!/^[\w-]{8,100}$/.test(key)) {
    throw new AppError(422, 'VALIDATION_ERROR', 'Confira os campos enviados.', [
      {
        field: KEY_HEADER,
        message: 'Mande no cabeçalho uma chave de 8 a 100 letras, números ou hifens.',
      },
    ]);
  }
  return key;
}
