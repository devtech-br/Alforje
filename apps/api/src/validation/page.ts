import { z } from 'zod';
import { wholeNumberFromUrl } from './number.ts';

/**
 * O que toda lista dividida em páginas aceita depois do "?": /orders?page=2&pageSize=10.
 * O meta conta o valor padrão para a documentação (/docs).
 */
export const pageSchema = z.object({
  page: wholeNumberFromUrl({ label: 'A página', min: 1, max: 1_000_000 })
    .default(1)
    .meta({ default: 1 }),
  pageSize: wholeNumberFromUrl({ label: 'O tamanho da página', min: 1, max: 50 })
    .default(20)
    .meta({ default: 20 }),
});

export type PageInput = z.infer<typeof pageSchema>;

/** O que o banco precisa para trazer só uma página: quantas linhas pular e quantas ler. */
export const toSkipAndTake = ({ page, pageSize }: PageInput) => ({
  skip: (page - 1) * pageSize,
  take: pageSize,
});

/** O resumo que vai junto com cada página, para o site saber quantas existem. */
export const toPagination = ({ page, pageSize }: PageInput, total: number) => ({
  page,
  pageSize,
  total,
  totalPages: Math.ceil(total / pageSize),
});
