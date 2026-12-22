import { randomUUID } from 'node:crypto';
import request, { type Response } from 'supertest';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createTestApp, tokenFor } from '../../test/app.ts';
import { clearDatabase, openTestDatabase } from '../../test/database.ts';
import { createAddress, createDistrict, createUser } from '../../test/factories/index.ts';
import type { District, User } from '../generated/prisma/client.ts';

const { prisma, close } = openTestDatabase();
const app = createTestApp({ prisma });
const URL = '/api/v1/me/addresses';

let ana: User;
let token: string;
let centro: District;

beforeEach(async () => {
  await clearDatabase(prisma);
  ana = await createUser(prisma);
  token = await tokenFor(ana);
  centro = await createDistrict(prisma, { name: 'Centro', x: 6, y: 6 });
});
afterAll(close);

const list = () => request(app).get(URL).auth(token, { type: 'bearer' });
const create = (body: object) => request(app).post(URL).auth(token, { type: 'bearer' }).send(body);
const update = (id: string, body: object) =>
  request(app).put(`${URL}/${id}`).auth(token, { type: 'bearer' }).send(body);
const remove = (id: string) => request(app).delete(`${URL}/${id}`).auth(token, { type: 'bearer' });

/** Um corpo válido. O teste troca só o que importa para ele. */
const casa = (changes: object = {}) => ({
  districtId: centro.id,
  street: 'Rua das Flores',
  number: '10',
  ...changes,
});
const fields = (resposta: Response) =>
  resposta.body.error.details.map((detalhe: { field: string }) => detalhe.field);
const defaultIds = async () =>
  (await prisma.address.findMany({ where: { userId: ana.id, isDefault: true } })).map(
    ({ id }) => id,
  );

/** Segura a linha da pessoa no banco até todas as requisições estarem esperando por ela. */
async function holdingUser(send: () => PromiseLike<Response>[]): Promise<Response[]> {
  let respostas: Promise<Response[]> | undefined;
  await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM users WHERE id = ${ana.id}::uuid FOR UPDATE`;
    const requisicoes = send();
    respostas = Promise.all(requisicoes);
    await vi.waitFor(async () => {
      const [fila] = await prisma.$queryRaw<{ total: number }[]>`
        SELECT count(*)::int AS total FROM pg_stat_activity
        WHERE datname = current_database() AND wait_event_type = 'Lock'`;
      expect(fila?.total).toBe(requisicoes.length);
    }, 4_000);
  });
  return respostas ?? [];
}

describe('quem pode usar', () => {
  it('responde 401 sem token', async () => {
    expect((await request(app).get(URL)).status).toBe(401);
  });

  it.each(['STORE_OWNER', 'COURIER', 'ADMIN'] as const)('responde 403 para %s', async (role) => {
    const outro = await tokenFor(await createUser(prisma, { role }));
    const resposta = await request(app).get(URL).auth(outro, { type: 'bearer' });
    expect(resposta.status).toBe(403);
    expect(resposta.body.error.code).toBe('FORBIDDEN');
  });

  it('responde 401 quando a conta foi apagada depois do login', async () => {
    await prisma.user.delete({ where: { id: ana.id } });
    expect((await create(casa())).status).toBe(401);
  });
});

describe('GET /me/addresses', () => {
  it('mostra só os endereços da pessoa, com o padrão em primeiro', async () => {
    const comum = { userId: ana.id, districtId: centro.id };
    await createAddress(prisma, { ...comum, street: 'Rua A' });
    await createAddress(prisma, { ...comum, street: 'Rua Z', isDefault: true });
    await createAddress(prisma, { ...comum, street: 'Rua B' });
    await createAddress(prisma, { street: 'Rua de outra pessoa' });
    const resposta = await list();
    expect(resposta.status).toBe(200);
    expect(resposta.body.addresses.map(({ street }: { street: string }) => street)).toEqual([
      'Rua Z',
      'Rua A',
      'Rua B',
    ]);
  });

  it('devolve uma lista vazia para quem ainda não tem endereço', async () => {
    expect((await list()).body).toEqual({ addresses: [] });
  });
});

describe('POST /me/addresses', () => {
  it('cria o endereço e devolve o bairro junto', async () => {
    const resposta = await create(casa({ street: '  Rua das Flores ', complement: 'Casa 2' }));
    expect(resposta.status).toBe(201);
    expect(resposta.body).toEqual({
      address: {
        id: expect.any(String),
        district: { id: centro.id, name: 'Centro' },
        street: 'Rua das Flores',
        number: '10',
        complement: 'Casa 2',
        isDefault: true,
      },
    });
  });

  it('calcula a posição a partir do bairro e ignora a que vier no corpo', async () => {
    await create(casa({ x: 0, y: 0 }));
    const { x, y } = await prisma.address.findFirstOrThrow();
    expect(Math.abs(x - centro.x)).toBeLessThanOrEqual(0.5);
    expect(Math.abs(y - centro.y)).toBeLessThanOrEqual(0.5);
  });

  it('ignora um userId no corpo: o endereço é sempre de quem está na conta', async () => {
    const bia = await createUser(prisma);
    await create(casa({ userId: bia.id }));
    expect((await prisma.address.findFirstOrThrow()).userId).toBe(ana.id);
  });

  it.each([undefined, null, '', '   '])(
    'guarda complemento vazio como null (%j)',
    async (vazio) => {
      expect((await create(casa({ complement: vazio }))).body.address.complement).toBeNull();
    },
  );

  it('faz do primeiro endereço o padrão, mesmo que a pessoa diga que não', async () => {
    expect((await create(casa({ isDefault: false }))).body.address.isDefault).toBe(true);
    expect((await create(casa({ number: '20' }))).body.address.isDefault).toBe(false);
  });

  it('troca o padrão quando o endereço novo pede', async () => {
    await create(casa());
    const { body } = await create(casa({ number: '20', isDefault: true }));
    expect(await defaultIds()).toEqual([body.address.id]);
  });

  it('não mexe no endereço padrão das outras pessoas', async () => {
    const daBia = await createAddress(prisma, { isDefault: true });
    await create(casa({ isDefault: true }));
    const depois = await prisma.address.findUniqueOrThrow({ where: { id: daBia.id } });
    expect(depois.isDefault).toBe(true);
  });

  it.each([
    ['sem bairro', { districtId: undefined }, 'districtId'],
    ['bairro que não é um id', { districtId: 'centro' }, 'districtId'],
    ['bairro que não existe', { districtId: randomUUID() }, 'districtId'],
    ['sem rua', { street: undefined }, 'street'],
    ['rua só com espaços', { street: '   ' }, 'street'],
    ['rua só com um caractere invisível', { street: '\u200B' }, 'street'],
    ['rua longa demais', { street: 'a'.repeat(121) }, 'street'],
    ['rua com caractere que o banco não aceita', { street: 'Rua\u0000' }, 'street'],
    ['sem número', { number: '' }, 'number'],
    ['número longo demais', { number: '1'.repeat(21) }, 'number'],
    ['complemento longo demais', { complement: 'a'.repeat(81) }, 'complement'],
    ['padrão que não é sim ou não', { isDefault: 'sim' }, 'isDefault'],
  ])('recusa %s', async (_caso, troca, campo) => {
    const resposta = await create(casa(troca));
    expect(resposta.status).toBe(422);
    expect(resposta.body.error.code).toBe('VALIDATION_ERROR');
    expect(fields(resposta)).toEqual([campo]);
    expect(await prisma.address.count()).toBe(0);
  });

  it('aceita os textos no tamanho máximo', async () => {
    const corpo = casa({
      street: 'á'.repeat(120),
      number: '1'.repeat(20),
      complement: 'c'.repeat(80),
    });
    expect((await create(corpo)).status).toBe(201);
  });

  it('aceita o quinto endereço e recusa o sexto', async () => {
    const comum = { userId: ana.id, districtId: centro.id };
    for (let i = 0; i < 4; i++) await createAddress(prisma, comum);
    expect((await create(casa())).status).toBe(201);
    const resposta = await create(casa());
    expect(resposta.status).toBe(409);
    expect(resposta.body.error.code).toBe('ADDRESS_LIMIT_REACHED');
    expect(await prisma.address.count()).toBe(5);
  });

  it('respeita o limite e o padrão único quando duas criações chegam juntas', async () => {
    const comum = { userId: ana.id, districtId: centro.id };
    for (let i = 0; i < 4; i++) await createAddress(prisma, comum);
    const novo = casa({ isDefault: true });
    const respostas = await holdingUser(() => [create(novo), create(novo)]);
    expect(respostas.map(({ status }) => status).sort()).toEqual([201, 409]);
    expect(await prisma.address.count()).toBe(5);
    expect(await defaultIds()).toHaveLength(1);
  });
});

describe('PUT /me/addresses/:id', () => {
  it('troca os dados e recalcula a posição', async () => {
    const vila = await createDistrict(prisma, { name: 'Vila', x: 1, y: 11 });
    const { id } = (await create(casa({ complement: 'Casa 2' }))).body.address;
    const resposta = await update(id, casa({ districtId: vila.id, street: 'Rua Nova' }));
    expect(resposta.status).toBe(200);
    expect(resposta.body.address).toEqual({
      id,
      district: { id: vila.id, name: 'Vila' },
      street: 'Rua Nova',
      number: '10',
      complement: null, // o PUT troca o endereço inteiro: o que não veio fica vazio
      isDefault: true,
    });
    const { x, y } = await prisma.address.findUniqueOrThrow({ where: { id } });
    expect(Math.abs(x - vila.x)).toBeLessThanOrEqual(0.5);
    expect(Math.abs(y - vila.y)).toBeLessThanOrEqual(0.5);
  });

  it('passa o padrão para este endereço', async () => {
    await create(casa());
    const { id } = (await create(casa({ number: '20' }))).body.address;
    expect((await update(id, casa({ isDefault: true }))).body.address.isDefault).toBe(true);
    expect(await defaultIds()).toEqual([id]);
  });

  it('não deixa a pessoa sem padrão: para trocar, é preciso escolher outro', async () => {
    const { id } = (await create(casa())).body.address;
    expect((await update(id, casa({ isDefault: false }))).body.address.isDefault).toBe(true);
  });

  it('recusa um bairro que não existe e não muda nada', async () => {
    const { id } = (await create(casa())).body.address;
    const resposta = await update(id, casa({ districtId: randomUUID(), street: 'Rua Nova' }));
    expect(resposta.status).toBe(422);
    expect(fields(resposta)).toEqual(['districtId']);
    expect((await prisma.address.findFirstOrThrow()).street).toBe('Rua das Flores');
  });
});

describe('DELETE /me/addresses/:id', () => {
  it('apaga o endereço e mantém o padrão', async () => {
    const padrao = (await create(casa())).body.address;
    const outro = (await create(casa({ number: '20' }))).body.address;
    expect((await remove(outro.id)).status).toBe(204);
    expect((await list()).body.addresses).toEqual([padrao]);
  });

  it('passa o padrão para o próximo da lista quando o padrão é apagado', async () => {
    const { id } = (await create(casa())).body.address;
    await create(casa({ street: 'Rua Z' }));
    const primeiroDaLista = (await create(casa({ street: 'Rua B' }))).body.address;
    await remove(id);
    expect(await defaultIds()).toEqual([primeiroDaLista.id]);
  });

  it('deixa apagar o último', async () => {
    const { id } = (await create(casa())).body.address;
    expect((await remove(id)).status).toBe(204);
    expect((await list()).body.addresses).toEqual([]);
  });
});

it('mantém um padrão só quando apagar e trocar chegam juntos', async () => {
  const padrao = (await create(casa())).body.address;
  const outro = (await create(casa({ number: '20' }))).body.address;
  await create(casa({ number: '15' })); // o próximo da lista, se o padrão for apagado
  await holdingUser(() => [
    remove(padrao.id),
    update(outro.id, casa({ number: '20', isDefault: true })),
  ]);
  expect(await defaultIds()).toEqual([outro.id]);
});

describe('endereço que não é da pessoa', () => {
  // A mesma resposta para os três casos: não conta que o endereço existe.
  it.each(['de outra pessoa', 'que não existe', 'com um id malformado'])(
    'responde 404 para um endereço %s, sem mudar nada',
    async (caso) => {
      const daBia = await createAddress(prisma, { street: 'Rua da Bia', isDefault: true });
      const id =
        caso === 'de outra pessoa' ? daBia.id : caso === 'que não existe' ? randomUUID() : 'abc';
      for (const resposta of [await update(id, casa()), await remove(id)]) {
        expect(resposta.status).toBe(404);
        expect(resposta.body.error.message).toBe('Endereço não encontrado.');
      }
      expect(await prisma.address.findMany()).toEqual([daBia]);
    },
  );
});
