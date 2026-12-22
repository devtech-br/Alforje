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
      .regex(/^\P{Cc}*$/u, `${label} tem um caractere inválido.`)
  );
}

/** Igual ao shortText, mas não aceita um texto vazio. */
export function requiredText(options: ShortTextOptions) {
  return shortText(options).min(1, options.missing);
}
