import { randomUUID } from 'node:crypto';
import request, { type Response } from 'supertest';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { createTestApp, tokenFor } from '../../test/app.ts';
import { clearDatabase, holdingRow, openTestDatabase } from '../../test/database.ts';
import { createDistrict, createStore, createUser } from '../../test/factories/index.ts';
import type { District, Store } from '../generated/prisma/client.ts';

const { prisma, close } = openTestDatabase();
const app = createTestApp({ prisma });
const URL = '/api/v1/my-store';

let loja: Store;
let vila: District;
let token: string;

beforeEach(async () => {
  await clearDatabase(prisma);
  loja = await createStore(prisma, { slug: 'nome-antigo' });
  vila = await createDistrict(prisma, { name: 'Vila', x: 1, y: 11 });
  token = await tokenFor({ id: loja.ownerId, role: 'STORE_OWNER' });
});
afterAll(close);

const read = () => request(app).get(URL).auth(token, { type: 'bearer' });
const update = (body: object) => request(app).put(URL).auth(token, { type: 'bearer' }).send(body);
const fields = ({ body }: Response) =>
  body.error.details.map(({ field }: { field: string }) => field);
const turno = (weekday: number, opensAt: string, closesAt: string) => ({
  weekday,
  opensAt,
  closesAt,
});
const dados = (changes: object = {}) => ({
  name: 'Pastel do Zé',
  category: 'PASTEL',
  districtId: vila.id,
  street: 'Rua Nova',
  number: '20',
  deliveryRadiusKm: 3,
  minOrderCents: 1500,
  avgPrepMinutes: 25,
  openingHours: [turno(5, '18:00', '02:00'), turno(1, '11:00', '15:00')],
  ...changes,
});

describe('quem pode usar', () => {
  it('responde 401 sem token', async () => {
    expect((await request(app).get(URL)).status).toBe(401);
    expect((await request(app).put(URL).send(dados())).status).toBe(401);
  });

  it.each(['CUSTOMER', 'COURIER', 'ADMIN'] as const)('responde 403 para %s', async (role) => {
    token = await tokenFor(await createUser(prisma, { role }));
    expect((await read()).status).toBe(403);
    expect((await update(dados())).status).toBe(403);
  });

  it('responde 404 para um lojista sem loja', async () => {
    token = await tokenFor(await createUser(prisma, { role: 'STORE_OWNER' }));
    for (const resposta of [await read(), await update(dados())]) {
      expect(resposta.status).toBe(404);
      expect(resposta.body.error.message).toBe('Você ainda não tem uma loja.');
    }
  });
});

describe('GET /my-store', () => {
  it('mostra a loja mesmo quando ela ainda não foi aprovada', async () => {
    await prisma.store.update({ where: { id: loja.id }, data: { status: 'PENDENTE' } });
    const resposta = await read();
    expect(resposta.status).toBe(200);
    expect(resposta.body.store).toMatchObject({
      id: loja.id,
      slug: 'nome-antigo',
      status: 'PENDENTE',
      isOpen: false,
      openingHours: [],
    });
  });
});

describe('PUT /my-store', () => {
  it('troca os dados e os horários, e mantém o endereço da página', async () => {
    await update(dados({ openingHours: [turno(2, '08:00', '12:00')] }));
    const resposta = await update(dados());
    expect(resposta.status).toBe(200);
    expect(resposta.body.store).toEqual({
      id: loja.id,
      slug: 'nome-antigo',
      status: 'ATIVA',
      name: 'Pastel do Zé',
      category: 'PASTEL',
      logoUrl: null,
      district: { id: vila.id, name: 'Vila' },
      street: 'Rua Nova',
      number: '20',
      deliveryRadiusKm: 3,
      minOrderCents: 1500,
      avgPrepMinutes: 25,
      ratingAvg: 0,
      ratingCount: 0,
      openingHours: [turno(1, '11:00', '15:00'), turno(5, '18:00', '02:00')],
      isOpen: expect.any(Boolean),
    });
    expect((await read()).body).toEqual(resposta.body);
  });

  it('recalcula a posição no mapa', async () => {
    await update(dados());
    const { x, y } = await prisma.store.findUniqueOrThrow({ where: { id: loja.id } });
    expect(Math.abs(x - vila.x)).toBeLessThanOrEqual(0.5);
    expect(Math.abs(y - vila.y)).toBeLessThanOrEqual(0.5);
  });

  it('não deixa o lojista aprovar a loja, mudar a nota ou trocar o dono', async () => {
    const outro = await createUser(prisma);
    await prisma.store.update({ where: { id: loja.id }, data: { status: 'BLOQUEADA' } });
    await update(dados({ status: 'ATIVA', ratingAvg: 5, ownerId: outro.id, slug: 'outro' }));
    expect(await prisma.store.findUniqueOrThrow({ where: { id: loja.id } })).toMatchObject({
      status: 'BLOQUEADA',
      ratingAvg: 0,
      ownerId: loja.ownerId,
      slug: 'nome-antigo',
    });
  });

  it('não mexe nas outras lojas', async () => {
    const outra = await createStore(prisma);
    await prisma.openingHour.create({ data: { storeId: outra.id, ...turno(3, '10:00', '12:00') } });
    await update(dados());
    expect(await prisma.store.findUniqueOrThrow({ where: { id: outra.id } })).toEqual(outra);
    expect(await prisma.openingHour.count({ where: { storeId: outra.id } })).toBe(1);
  });

  it('aceita uma loja sem nenhum horário, que fica sempre fechada', async () => {
    const { body } = await update(dados({ openingHours: [] }));
    expect(body.store).toMatchObject({ openingHours: [], isOpen: false });
  });

  it('guarda um conjunto de horários só quando duas trocas chegam juntas', async () => {
    const respostas = await holdingRow(prisma, 'stores', loja.id, () => [
      update(dados({ openingHours: [turno(1, '10:00', '14:00')] })),
      update(dados({ openingHours: [turno(1, '11:00', '15:00')] })),
    ]);
    expect(respostas.map(({ status }) => status)).toEqual([200, 200]);
    expect(await prisma.openingHour.count()).toBe(1);
  });

  it.each([
    ['sem nome', { name: ' ' }, 'name'],
    ['nome longo demais', { name: 'a'.repeat(81) }, 'name'],
    ['categoria que não existe', { category: 'SUSHI' }, 'category'],
    ['bairro que não existe', { districtId: randomUUID() }, 'districtId'],
    ['sem rua', { street: '' }, 'street'],
    ['sem número', { number: '' }, 'number'],
    ['raio zero', { deliveryRadiusKm: 0 }, 'deliveryRadiusKm'],
    ['raio maior que a cidade', { deliveryRadiusKm: 21 }, 'deliveryRadiusKm'],
    ['pedido mínimo negativo', { minOrderCents: -1 }, 'minOrderCents'],
    ['pedido mínimo com centavo quebrado', { minOrderCents: 10.5 }, 'minOrderCents'],
    ['pedido mínimo em texto', { minOrderCents: '1500' }, 'minOrderCents'],
    ['preparo de zero minutos', { avgPrepMinutes: 0 }, 'avgPrepMinutes'],
    ['sem horários', { openingHours: undefined }, 'openingHours'],
    [
      'dia que não existe',
      { openingHours: [turno(7, '10:00', '12:00')] },
      'openingHours.0.weekday',
    ],
    [
      'hora que não existe',
      { openingHours: [turno(1, '24:00', '12:00')] },
      'openingHours.0.opensAt',
    ],
    ['hora sem o zero', { openingHours: [turno(1, '08:00', '9:00')] }, 'openingHours.0.closesAt'],
    [
      'turno que abre e fecha na mesma hora',
      { openingHours: [turno(1, '10:00', '10:00')] },
      'openingHours.0.closesAt',
    ],
    [
      'turnos que se misturam',
      { openingHours: [turno(1, '18:00', '02:00'), turno(2, '01:00', '05:00')] },
      'openingHours',
    ],
    [
      'turnos demais',
      { openingHours: Array.from({ length: 22 }, () => turno(1, '10:00', '11:00')) },
      'openingHours',
    ],
  ])('recusa %s e não muda nada', async (_caso, troca, campo) => {
    const resposta = await update(dados(troca));
    expect(resposta.status).toBe(422);
    expect(fields(resposta)).toEqual([campo]);
    expect(await prisma.store.findUniqueOrThrow({ where: { id: loja.id } })).toEqual(loja);
  });
});
