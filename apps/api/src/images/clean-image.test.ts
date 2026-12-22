import sharp from 'sharp';
import { describe, expect, it } from 'vitest';
import { picture } from '../../test/images.ts';
import { cleanImage } from './clean-image.ts';

const refused = expect.objectContaining({ status: 422, code: 'INVALID_IMAGE' });

describe('o que entra', () => {
  it.each(['jpeg', 'png', 'webp'] as const)('aceita %s e devolve WebP', async (format) => {
    const limpa = await cleanImage(await picture().toFormat(format).toBuffer());
    expect(await sharp(limpa).metadata()).toMatchObject({ format: 'webp', width: 40, height: 20 });
  });

  it.each(['gif', 'tiff', 'avif'] as const)('recusa %s, mesmo sendo uma imagem', async (format) => {
    await expect(cleanImage(await picture().toFormat(format).toBuffer())).rejects.toEqual(refused);
  });

  it('recusa SVG, que pode levar um programa dentro', async () => {
    const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="9" height="9"><rect/></svg>';
    await expect(cleanImage(Buffer.from(svg))).rejects.toEqual(refused);
  });

  it('recusa um arquivo que só começa como PNG', async () => {
    const png = await picture().png().toBuffer();
    const falso = Buffer.concat([png.subarray(0, 8), Buffer.from('isto não é uma imagem')]);
    await expect(cleanImage(falso)).rejects.toEqual(refused);
  });

  it('recusa uma imagem cortada no meio', async () => {
    const pixels = Buffer.from(Array.from({ length: 200 * 200 * 3 }, (_, i) => (i * i * 7) % 251));
    const raw = { width: 200, height: 200, channels: 3 } as const;
    const jpg = await sharp(pixels, { raw }).jpeg().toBuffer();
    await expect(cleanImage(jpg.subarray(0, jpg.length / 2))).rejects.toEqual(refused);
  });

  it('recusa um arquivo vazio', async () => {
    await expect(cleanImage(Buffer.alloc(0))).rejects.toEqual(refused);
  });

  it('recusa um arquivo pequeno que abre numa imagem gigante', async () => {
    const bomba = await picture(5001, 5000).png().toBuffer();
    expect(bomba.length).toBeLessThan(500_000);
    await expect(cleanImage(bomba)).rejects.toEqual(refused);
  });
});

describe('o que sai', () => {
  it('não leva os dados escondidos da foto, como o lugar onde ela foi tirada', async () => {
    const foto = await picture()
      .withExif({ IFD0: { Copyright: 'Fulana' }, IFD3: { GPSLatitude: '19/1 55/1 0/1' } })
      .jpeg()
      .toBuffer();
    expect((await sharp(foto).metadata()).exif).toBeDefined();
    const limpa = await cleanImage(foto);
    expect((await sharp(limpa).metadata()).exif).toBeUndefined();
    expect(limpa.includes('Fulana')).toBe(false);
  });

  it('desvira a foto que o celular guardou deitada', async () => {
    const deitada = await picture(40, 20).withMetadata({ orientation: 6 }).jpeg().toBuffer();
    const { width, height } = await sharp(await cleanImage(deitada)).metadata();
    expect({ width, height }).toEqual({ width: 20, height: 40 });
  });

  it('diminui a imagem grande sem mudar a proporção', async () => {
    const limpa = await cleanImage(await picture(2048, 1024).png().toBuffer());
    expect(await sharp(limpa).metadata()).toMatchObject({ width: 1024, height: 512 });
  });
});
