// Onde as imagens ficam guardadas. O resto da API só conhece a interface ImageStorage: para
// trocar a pasta por um serviço na nuvem, basta escrever outra função que a cumpra.
import { randomUUID } from 'node:crypto';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { Logger } from 'pino';

export interface ImageStorage {
  /** Guarda a imagem, já limpa, e devolve o nome dela. */
  save(image: Buffer): Promise<string>;
  /** Devolve a imagem, ou null se ela não existe. */
  read(name: string): Promise<Buffer | null>;
  /** Apaga a imagem. Se não conseguir, avisa no log e segue: no máximo, sobra um arquivo. */
  remove(name: string): Promise<void>;
}

// O nome vem do endereço que a pessoa pediu. Sem esta conferência, "../../.env" leria um
// arquivo de fora da pasta.
const IMAGE_NAME = /^[0-9a-f-]{36}\.webp$/;

/** Guarda as imagens numa pasta do computador. */
export function createDiskStorage(folder: string, logger: Logger): ImageStorage {
  return {
    async save(image) {
      // Sempre um nome novo, nunca o que a pessoa mandou: um arquivo não apaga o outro.
      const name = `${randomUUID()}.webp`;
      await mkdir(folder, { recursive: true });
      await writeFile(join(folder, name), image);
      return name;
    },

    async read(name) {
      if (!IMAGE_NAME.test(name)) return null;
      try {
        return await readFile(join(folder, name));
      } catch (erro) {
        // ENOENT é o código do sistema para "este arquivo não existe".
        if ((erro as NodeJS.ErrnoException).code === 'ENOENT') return null;
        throw erro;
      }
    },

    async remove(name) {
      try {
        await rm(join(folder, name), { force: true });
      } catch (erro) {
        logger.warn({ err: erro, image: name }, 'não deu para apagar uma imagem');
      }
    },
  };
}
