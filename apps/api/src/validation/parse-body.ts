import type { Request } from 'express';
import type { z } from 'zod';
import { AppError } from '../errors/app-error.ts';

/**
 * Confere o corpo da requisição e devolve só os campos que o schema conhece. O que vier a
 * mais é descartado: ninguém vira administrador mandando um "role" no cadastro.
 */
export function parseBody<Schema extends z.ZodType>(schema: Schema, req: Request): z.infer<Schema> {
  // Sem corpo, ou com uma lista no lugar do objeto, todos os campos estão faltando.
  const body: unknown = Array.isArray(req.body) ? {} : (req.body ?? {});
  const result = schema.safeParse(body);
  if (result.success) return result.data;

  const details = result.error.issues.map((issue) => ({
    field: issue.path.join('.'),
    message: issue.message,
  }));
  throw new AppError(422, 'VALIDATION_ERROR', 'Confira os campos enviados.', details);
}
