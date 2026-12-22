import { raw, type Request } from 'express';
import type { ImageStorage } from './image-storage.ts';
import { cleanImage, invalidImage } from './clean-image.ts';

/**
 * Lê a imagem, que vem sozinha no corpo da requisição. Use depois do requireAuth: assim,
 * quem não pode enviar nem chega a ocupar a memória da API.
 */
export const readUpload = raw({
  limit: '2mb',
  type: () => true, // o Content-Type é só o que a pessoa diz; quem confere é o cleanImage
});

/** Os bytes que o readUpload leu. */
export function uploadedBytes(req: Request): Buffer {
  const body: unknown = req.body;
  if (!Buffer.isBuffer(body)) throw invalidImage(); // sem corpo, ou um JSON
  return body;
}

/**
 * Guarda a imagem nova e apaga a antiga. O disco não participa da transação do banco, então
 * a ordem importa: primeiro o arquivo novo, depois o banco e só no fim o arquivo antigo. Em
 * nenhum momento o banco aponta para um arquivo que não existe.
 *
 * O "record" grava o nome novo no banco e devolve o antigo, junto com a resposta da rota.
 */
export async function replaceImage<Result>(
  storage: ImageStorage,
  upload: Buffer,
  record: (newName: string) => Promise<{ oldName: string | null; result: Result }>,
): Promise<Result> {
  const newName = await storage.save(await cleanImage(upload));
  try {
    const { oldName, result } = await record(newName);
    if (oldName) await storage.remove(oldName);
    return result;
  } catch (erro) {
    await storage.remove(newName); // o banco não mudou: ninguém vai usar este arquivo
    throw erro;
  }
}
