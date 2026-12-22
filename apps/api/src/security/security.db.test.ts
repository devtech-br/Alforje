import request from 'supertest';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { createTestApp } from '../../test/app.ts';
import { clearDatabase, openTestDatabase } from '../../test/database.ts';

const { prisma, close } = openTestDatabase();
beforeEach(() => clearDatabase(prisma));
afterAll(close);

const ana = { email: 'ana@example.com', password: 'segredo123' };
const limits = { loginFailures: 2, accountRequests: 3 };
type App = ReturnType<typeof createTestApp>;
const post = (app: App, path: string, body: object, headers: Record<string, string> = {}) =>
  request(app).post(`/api/v1/auth${path}`).set(headers).send(body);
const register = (app: App, email = ana.email) =>
  post(app, '/register', { ...ana, email, name: 'Ana' });
const wrongLogin = (app: App, headers = {}) =>
  post(app, '/login', { ...ana, password: 'errada' }, headers);

describe('o limite de tentativas de login', () => {
  it('bloqueia depois de várias senhas erradas, até com a senha certa', async () => {
    const app = createTestApp({ prisma, limits });
    await register(app);
    for (let i = 0; i < 2; i++) expect((await wrongLogin(app)).status).toBe(401);
    const resposta = await post(app, '/login', ana);
    expect(resposta.status).toBe(429);
    expect(resposta.body.error.code).toBe('TOO_MANY_REQUESTS');
    const seconds = Number(resposta.get('Retry-After'));
    expect(seconds).toBeGreaterThan(14 * 60);
    expect(seconds).toBeLessThanOrEqual(15 * 60);
  });

  it('não conta quem acerta a senha', async () => {
    const app = createTestApp({ prisma, limits });
    await register(app);
    for (let i = 0; i < 4; i++) expect((await post(app, '/login', ana)).status).toBe(200);
  });

  it('não atrapalha as outras rotas', async () => {
    const app = createTestApp({ prisma, limits });
    for (let i = 0; i < 3; i++) await wrongLogin(app);
    expect((await request(app).get('/api/v1/stores')).status).toBe(200);
    expect((await register(app)).status).toBe(201);
  });
});

it('limita juntos o cadastro e a troca de senha, que gastam mais do servidor', async () => {
  const app = createTestApp({ prisma, limits });
  expect((await register(app)).status).toBe(201);
  expect((await post(app, '/forgot-password', { email: ana.email })).status).toBe(202);
  expect((await post(app, '/reset-password', { token: 'x', password: 'nova-1234' })).status).toBe(
    400,
  );
  expect((await register(app, 'bia@example.com')).status).toBe(429);
  expect((await post(app, '/forgot-password', { email: ana.email })).status).toBe(429);
  expect((await post(app, '/reset-password', {})).status).toBe(429);
});

describe('de quem é a tentativa', () => {
  const block = async (app: App, headers: Record<string, string>) => {
    for (let i = 0; i < 2; i++) await wrongLogin(app, headers);
    expect((await wrongLogin(app, headers)).status).toBe(429);
  };

  it('não acredita no X-Forwarded-For, que qualquer um pode inventar', async () => {
    const app = createTestApp({ prisma, limits });
    await block(app, { 'X-Forwarded-For': '203.0.113.1' });
    expect((await wrongLogin(app, { 'X-Forwarded-For': '203.0.113.2' })).status).toBe(429);
    expect((await wrongLogin(app, { 'CF-Connecting-IP': '203.0.113.2' })).status).toBe(429);
  });

  it('separa as pessoas pelo cabeçalho que a hospedagem garante', async () => {
    const app = createTestApp({ prisma, limits, clientIpHeader: 'CF-Connecting-IP' });
    await block(app, { 'CF-Connecting-IP': '203.0.113.1' });
    expect((await wrongLogin(app, { 'CF-Connecting-IP': '203.0.113.2' })).status).toBe(401);
  });

  it('junta os endereços IPv6 da mesma casa', async () => {
    const app = createTestApp({ prisma, limits, clientIpHeader: 'CF-Connecting-IP' });
    await block(app, { 'CF-Connecting-IP': '2001:db8:1:2::1' });
    expect((await wrongLogin(app, { 'CF-Connecting-IP': '2001:db8:1:2::2' })).status).toBe(429);
    expect((await wrongLogin(app, { 'CF-Connecting-IP': '2001:db8:9:9::1' })).status).toBe(401);
  });

  it('usa o endereço da conexão se o cabeçalho faltar ou não for um IP', async () => {
    const app = createTestApp({ prisma, limits, clientIpHeader: 'CF-Connecting-IP' });
    await wrongLogin(app);
    await wrongLogin(app, { 'CF-Connecting-IP': 'inventado' });
    expect((await wrongLogin(app)).status).toBe(429);
  });
});
