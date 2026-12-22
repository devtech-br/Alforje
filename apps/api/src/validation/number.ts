import { z } from 'zod';

type WholeNumberOptions = {
  /** O nome do campo, com o artigo, para as mensagens: "O raio de entrega". */
  label: string;
  min: number;
  max: number;
};

/** Um número inteiro, dentro de um limite. Um texto como "10" é recusado. */
export function wholeNumber({ label, min, max }: WholeNumberOptions) {
  const message = `${label} precisa ser um número inteiro de ${min} a ${max}.`;
  return z.int(message).min(min, message).max(max, message);
}

/** O mesmo, para um valor que vem no endereço (?page=2). Lá, tudo chega como texto. */
export function wholeNumberFromUrl(options: WholeNumberOptions) {
  const { label, min, max } = options;
  return z
    .string()
    .regex(/^\d+$/, `${label} precisa ser um número inteiro de ${min} a ${max}.`)
    .transform(Number)
    .pipe(wholeNumber(options))
    .meta({ type: 'integer', minimum: min, maximum: max, pattern: undefined }); // para o /docs
}
