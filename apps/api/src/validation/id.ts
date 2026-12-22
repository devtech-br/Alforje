import { z } from 'zod';

/** O banco recusa, com erro, procurar por um id que não tem o formato de um id. */
export const isId = (text: string) => z.uuid().safeParse(text).success;
