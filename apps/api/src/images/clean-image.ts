// Prepara a imagem que alguém mandou antes de ela ir para o disco. O nome do arquivo e o
// Content-Type são só o que a pessoa diz. Aqui, quem decide é o conteúdo.
import sharp from 'sharp';
import { AppError } from '../errors/app-error.ts';

// O sharp abre muitos formatos. Aqui ele só pode abrir três: menos código no caminho de um
// arquivo malicioso. O SVG fica de fora porque é um texto que pode levar JavaScript dentro.
sharp.block({ operation: ['VipsForeignLoad'] });
sharp.unblock({
  operation: ['VipsForeignLoadJpeg', 'VipsForeignLoadPng', 'VipsForeignLoadWebp'],
});

// Um arquivo de poucos kB pode abrir numa imagem gigante e acabar com a memória da API.
// 25 milhões de pixels bastam para uma foto de celular de 5000 x 5000.
const MAX_PIXELS = 25_000_000;
const MAX_SIDE = 1024;

/**
 * Abre a imagem e cria outra, em WebP, só com o desenho. Os dados escondidos da foto (EXIF),
 * como o lugar onde ela foi tirada, ficam para trás.
 */
export async function cleanImage(upload: Buffer): Promise<Buffer> {
  try {
    return await sharp(upload, { limitInputPixels: MAX_PIXELS })
      .autoOrient() // o celular guarda a foto deitada e anota no EXIF que é para virar
      .resize({ width: MAX_SIDE, height: MAX_SIDE, fit: 'inside', withoutEnlargement: true })
      .webp()
      .toBuffer();
  } catch {
    throw invalidImage();
  }
}

export const invalidImage = (
  message = 'Envie uma imagem JPG, PNG ou WebP que abra normalmente, com até 25 milhões de pixels.',
) => new AppError(422, 'INVALID_IMAGE', message);
