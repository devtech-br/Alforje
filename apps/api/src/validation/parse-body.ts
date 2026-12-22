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
  return validate(schema, body);
}

/** Confere o que vem no endereço, depois do "?": /stores?category=PIZZA&page=2. */
export function parseQuery<Schema extends z.ZodType>(
  schema: Schema,
  req: Request,
): z.infer<Schema> {
  return validate(schema, req.query);
}

function validate<Schema extends z.ZodType>(schema: Schema, input: unknown): z.infer<Schema> {
  const result = schema.safeParse(input);
  if (result.success) return result.data;

  const details = result.error.issues.map((issue) => ({
    field: issue.path.join('.'),
    message: issue.message,
  }));
  throw new AppError(422, 'VALIDATION_ERROR', 'Confira os campos enviados.', details);
}
