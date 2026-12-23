import { randomUUID } from 'node:crypto';
import request from 'supertest';
import sharp from 'sharp';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createTestApp, tokenFor } from '../../test/app.ts';
import { clearDatabase, holdingRow, openTestDatabase } from '../../test/database.ts';
import {
  createMenuCategory,
  createMenuItem,
  createStore,
  createUser,
} from '../../test/factories/index.ts';
import { openTestImages, picture } from '../../test/images.ts';
import type { MenuItem, Store } from '../generated/prisma/client.ts';

const { prisma, close } = openTestDatabase();
const LOGO = '/api/v1/my-store/logo';
const ITEMS = '/api/v1/my-store/menu/items';
const MB = 1024 * 1024;

let images: ReturnType<typeof openTestImages>;
let app: ReturnType<typeof createTestApp>;
let png: Buffer;
let loja: Store;
let item: MenuItem;
let token: string;

beforeAll(async () => {
  png = await picture().png().toBuffer();
});
beforeEach(async () => {
  images = openTestImages();
  app = createTestApp({ prisma, images: images.storage });
  await clearDatabase(prisma);
  loja = await createStore(prisma, { slug: 'fogao' });
  const { id } = await createMenuCategory(prisma, { storeId: loja.id });
  item = await createMenuItem(prisma, { menuCategoryId: id });
  token = await tokenFor({ id: loja.ownerId, role: 'STORE_OWNER' });
});
afterEach(() => images.clear());
afterAll(close);

const upload = (url: string, body: Buffer = png, type = 'image/png') =>
  request(app).post(url).auth(token, { type: 'bearer' }).set('Content-Type', type).send(body);
const photoOf = (id: string) => `${ITEMS}/${id}/photo`;

describe('logo e foto', () => {
  it('a loja ganha o logo, na página dela, na lista e na área do lojista', async () => {
    const resposta = await upload(LOGO);
    expect(resposta.status).toBe(200);
    const { logoUrl } = resposta.body.store;
    expect(logoUrl).toMatch(/^\/api\/v1\/images\/[0-9a-f-]{36}\.webp$/);
    expect(resposta.body.store).not.toHaveProperty('logoPath');

    const loja = await request(app).get('/api/v1/stores/fogao');
    const lista = await request(app).get('/api/v1/stores');
    expect(loja.body.store.logoUrl).toBe(logoUrl);
    expect(lista.body.stores[0].logoUrl).toBe(logoUrl);
  });

  it('o item ganha a foto, que aparece no cardápio', async () => {
    const resposta = await upload(photoOf(item.id));
    expect(resposta.status).toBe(200);
    expect(resposta.body.item).toMatchObject({ id: item.id, photoUrl: expect.any(String) });
    expect(resposta.body.item).not.toHaveProperty('photoPath');
    const { body } = await request(app).get('/api/v1/stores/fogao/menu');
    expect(body.categories[0].items[0].photoUrl).toBe(resposta.body.item.photoUrl);
  });

  it('qualquer pessoa vê a imagem, e o navegador pode guardar', async () => {
    const { body } = await upload(LOGO);
    const imagem = await request(app).get(body.store.logoUrl);
    expect(imagem.status).toBe(200);
    expect(imagem.headers['content-type']).toBe('image/webp');
    expect(imagem.headers['cache-control']).toBe('public, max-age=31536000, immutable');
    // O site pode estar em outro endereço, e mesmo assim precisa mostrar a imagem.
    expect(imagem.headers['cross-origin-resource-policy']).toBe('cross-origin');
    expect((await sharp(imagem.body).metadata()).format).toBe('webp');
  });

  it.each([`${randomUUID()}.webp`, '..%2f..%2f.env', '%00'])(
    'responde 404 para a imagem %s',
    async (name) => {
      const resposta = await request(app).get(`/api/v1/images/${name}`);
      expect(resposta.status).toBe(404);
      expect(resposta.body.error.code).toBe('NOT_FOUND');
    },
  );
});

describe('os arquivos no disco', () => {
  it('a imagem nova toma o lugar da antiga', async () => {
    for (const url of [LOGO, photoOf(item.id)]) {
      await upload(url);
      const antes = images.files();
      expect((await upload(url)).status).toBe(200);
      expect(images.files()).toHaveLength(antes.length);
      expect(images.files()).not.toEqual(antes);
    }
  });

  it('sobra um arquivo só quando dois envios chegam juntos', async () => {
    const enviarDuas = (url: string) =>
      holdingRow(prisma, 'stores', loja.id, () => [upload(url), upload(url)]);

    await enviarDuas(LOGO);
    const { logoPath } = await prisma.store.findUniqueOrThrow({ where: { id: loja.id } });
    expect(images.files()).toEqual([logoPath]);

    await enviarDuas(photoOf(item.id));
    const { photoPath } = await prisma.menuItem.findUniqueOrThrow({ where: { id: item.id } });
    expect(images.files().sort()).toEqual([logoPath, photoPath].sort());
  });

  it('apagar o item apaga a foto', async () => {
    await upload(photoOf(item.id));
    await request(app).delete(`${ITEMS}/${item.id}`).auth(token, { type: 'bearer' });
    expect(images.files()).toEqual([]);
  });

  it('trocar os dados da loja e do item não mexe nas imagens', async () => {
    await upload(photoOf(item.id));
    const { body } = await request(app)
      .put(`${ITEMS}/${item.id}`)
      .auth(token, { type: 'bearer' })
      .send({ menuCategoryId: item.menuCategoryId, name: 'Outro', priceCents: 100 });
    expect(body.item).toMatchObject({ name: 'Outro', photoUrl: expect.any(String) });
    expect(images.files()).toHaveLength(1);
  });
});

describe('o que a API recusa, sem guardar nada', () => {
  afterEach(() => expect(images.files()).toEqual([]));

  it('401 sem token e 403 para quem não é lojista', async () => {
    for (const url of [LOGO, photoOf(item.id)]) {
      expect((await request(app).post(url)).status).toBe(401);
    }
    token = await tokenFor(await createUser(prisma));
    for (const url of [LOGO, photoOf(item.id)]) expect((await upload(url)).status).toBe(403);
  });

  it('404 para um lojista sem loja', async () => {
    token = await tokenFor(await createUser(prisma, { role: 'STORE_OWNER' }));
    expect((await upload(LOGO)).status).toBe(404);
  });

  it('404 para o item de outra loja, que não existe ou com o id malformado', async () => {
    const outro = await createMenuItem(prisma);
    for (const id of [outro.id, randomUUID(), 'abc']) {
      expect((await upload(photoOf(id))).status).toBe(404);
    }
    expect(await prisma.menuItem.findUnique({ where: { id: outro.id } })).toEqual(outro);
  });

  it('422 para um texto que diz ser PNG', async () => {
    const resposta = await upload(LOGO, Buffer.from('oi'));
    expect(resposta.status).toBe(422);
    expect(resposta.body.error.code).toBe('INVALID_IMAGE');
  });

  it('422 sem corpo e com JSON no lugar da imagem', async () => {
    const enviar = () => request(app).post(LOGO).auth(token, { type: 'bearer' });
    for (const resposta of [await enviar(), await enviar().send({ logo: 'x' })]) {
      expect(resposta.status).toBe(422);
      expect(resposta.body.error.code).toBe('INVALID_IMAGE');
    }
  });

  it('422 para um formulário, explicando como mandar', async () => {
    const resposta = await request(app)
      .post(LOGO)
      .auth(token, { type: 'bearer' })
      .attach('logo', png, 'logo.png');
    expect(resposta.status).toBe(422);
    expect(resposta.body.error).toMatchObject({
      code: 'INVALID_IMAGE',
      message: expect.stringContaining('sem formulário'),
    });
  });

  it('413 acima de 2 MB', async () => {
    const resposta = await upload(LOGO, Buffer.alloc(2 * MB + 1));
    expect(resposta.status).toBe(413);
    expect(resposta.body.error.code).toBe('PAYLOAD_TOO_LARGE');
  });
});

it('aceita um arquivo de exatamente 2 MB, com qualquer Content-Type', async () => {
  // O que vem depois do fim de um PNG é ignorado. Serve para chegar ao tamanho exato.
  const cheio = Buffer.concat([png, Buffer.alloc(2 * MB - png.length)]);
  expect((await upload(LOGO, cheio, 'application/octet-stream')).status).toBe(200);
});
