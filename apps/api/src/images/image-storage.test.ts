import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { openTestImages } from '../../test/images.ts';
import { createLogger } from '../logging/logger.ts';
import { createDiskStorage } from './image-storage.ts';

let images: ReturnType<typeof openTestImages>;
beforeEach(() => {
  images = openTestImages();
});
afterEach(() => images.clear());

it('guarda, lê e apaga', async () => {
  const name = await images.storage.save(Buffer.from('a'));
  expect(name).toMatch(/^[0-9a-f-]{36}\.webp$/);
  expect(await images.storage.read(name)).toEqual(Buffer.from('a'));
  await images.storage.remove(name);
  expect(await images.storage.read(name)).toBeNull();
  expect(images.files()).toEqual([]);
});

it('cria a pasta na primeira imagem', async () => {
  const storage = createDiskStorage(join(images.folder, 'nova', 'pasta'), createLogger('silent'));
  const name = await storage.save(Buffer.from('a'));
  expect(await storage.read(name)).toEqual(Buffer.from('a'));
});

it('só lê nomes que ele mesmo cria', async () => {
  // Dois arquivos de verdade: um fora da pasta das imagens e outro dentro.
  const vizinho = `${images.folder}-vizinho.webp`;
  writeFileSync(vizinho, 'x');
  writeFileSync(join(images.folder, '.env'), 'x');
  try {
    expect(await images.storage.read(`../${basename(vizinho)}`)).toBeNull();
    expect(await images.storage.read('.env')).toBeNull();
  } finally {
    rmSync(vizinho);
  }
});

it('não derruba a requisição quando não consegue apagar', async () => {
  const lines: string[] = [];
  const logger = createLogger('warn', { write: (line) => void lines.push(line) });
  const storage = createDiskStorage(images.folder, logger);
  const name = await storage.save(Buffer.from('a'));
  await storage.remove(name);
  // Uma pasta com o nome da imagem: o comando de apagar arquivo falha nela.
  mkdirSync(join(images.folder, name));
  await storage.remove(name);
  expect(lines.join()).toContain(name);
});
