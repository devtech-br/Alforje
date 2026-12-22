import { z } from 'zod';

type ShortTextOptions = {
  /** O nome do campo, com o artigo, para as mensagens: "A rua". */
  label: string;
  /** A mensagem para quando o campo falta: "Informe a rua." */
  missing: string;
  max: number;
};

/** Um texto curto, como um nome ou uma rua. Tira os espaços das pontas. */
export function shortText({ label, missing, max }: ShortTextOptions) {
  return (
    z
      .string(missing)
      .trim()
      .max(max, `${label} pode ter até ${max} caracteres.`)
      // Caracteres de controle não aparecem na tela, e o banco recusa um deles.
      .refine((text) => !/\p{Cc}/u.test(text), `${label} tem um caractere inválido.`)
  );
}

/**
 * Igual ao shortText, mas precisa ter alguma letra ou número. Isso recusa o texto vazio e
 * também o que só parece vazio, feito de caracteres invisíveis.
 */
export function requiredText(options: ShortTextOptions) {
  return shortText(options).refine((text) => /[\p{L}\p{N}]/u.test(text), options.missing);
}
