import request from 'supertest';
import { afterAll, beforeEach, expect, it } from 'vitest';
import { createTestApp } from '../../test/app.ts';
import { clearDatabase, openTestDatabase } from '../../test/database.ts';
import { createDistrict } from '../../test/factories/index.ts';

const { prisma, close } = openTestDatabase();
const app = createTestApp({ prisma });

beforeEach(() => clearDatabase(prisma));
afterAll(close);

it('lista os bairros em ordem alfabética, sem pedir login', async () => {
  const vila = await createDistrict(prisma, { name: 'Vila do Caldo de Cana' });
  const agua = await createDistrict(prisma, { name: 'Água de Coco' });
  const centro = await createDistrict(prisma, { name: 'Centro' });
  const resposta = await request(app).get('/api/v1/districts');
  expect(resposta.status).toBe(200);
  // "Água" vem antes de "Centro": o acento não joga a palavra para o fim da lista.
  expect(resposta.body).toEqual({
    districts: [agua, centro, vila].map(({ id, name }) => ({ id, name })),
  });
});
