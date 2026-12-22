import { mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import sharp from 'sharp';
import { createDiskStorage } from '../src/images/image-storage.ts';
import { createLogger } from '../src/logging/logger.ts';

/** Um lugar para guardar imagens que só existe durante o teste. Chame o clear() no fim. */
export function openTestImages() {
  const folder = mkdtempSync(join(tmpdir(), 'alforje-imagens-'));
  return {
    storage: createDiskStorage(folder, createLogger('silent')),
    folder,
    files: () => readdirSync(folder),
    clear: () => rmSync(folder, { recursive: true, force: true }),
  };
}

/** Uma imagem de uma cor só, para mandar num teste. */
export function picture(width = 40, height = 20) {
  return sharp({ create: { width, height, channels: 3, background: '#c2410c' } });
}
