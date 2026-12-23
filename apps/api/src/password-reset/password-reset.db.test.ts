import { createHash } from 'node:crypto';
import request from 'supertest';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createTestApp } from '../../test/app.ts';
import { clearDatabase, holdingRow, openTestDatabase } from '../../test/database.ts';
import { createUser } from '../../test/factories/index.ts';
import type { User } from '../generated/prisma/client.ts';
import type { Mail } from '../mail/mailer.ts';

const { prisma, close } = openTestDatabase();
const sent: Mail[] = [];
const mailer = { send: async (mail: Mail) => void sent.push(mail) };
const app = createTestApp({ prisma, mailer, siteUrl: 'https://site.example' });

const ANTIGA = 'segredo123';
const NOVA = 'outra-senha-9';
let ana: User;

beforeEach(async () => {
  await clearDatabase(prisma);
  sent.length = 0;
  await post('/register', { name: 'Ana Souza', email: 'ana@example.com', password: ANTIGA });
  ana = await prisma.user.findFirstOrThrow();
});
afterAll(close);

const post = (path: string, body: object) =>
  request(app)
    .post(`/api/v1/auth${path}`)
    .send(body)
    .then((resposta) => resposta);
const forgot = (email: string) => post('/forgot-password', { email });
const reset = (token: string, password = NOVA) => post('/reset-password', { token, password });
const login = (password: string) => post('/login', { email: ana.email, password });
const tokenIn = (mail: Mail | undefined) => /#token=([\w-]+)/.exec(mail?.text ?? '')?.[1] ?? '';

/** Pede o link e espera o e-mail, que sai depois da resposta. */
async function askForToken(): Promise<string> {
  const before = sent.length;
  await forgot(ana.email);
  await vi.waitFor(() => expect(sent.length).toBe(before + 1));
  return tokenIn(sent.at(-1));
}
const toHash = (token: string) => createHash('sha256').update(token).digest('hex');

describe('POST /auth/forgot-password', () => {
  it('manda um e-mail com o link do site', async () => {
    expect((await forgot(' ANA@example.com ')).status).toBe(202);
    await vi.waitFor(() => expect(sent).toHaveLength(1));
    expect(sent[0]).toMatchObject({ to: 'ana@example.com', subject: 'Troque a sua senha' });
    expect(sent[0]?.text).toContain('https://site.example/redefinir-senha#token=');
    expect(sent[0]?.text).toContain('30 minutos');
  });

  it('guarda no banco só o hash, com 30 minutos de validade', async () => {
    const token = await askForToken();
    const saved = await prisma.passwordReset.findFirstOrThrow();
    expect(saved).toMatchObject({ userId: ana.id, tokenHash: toHash(token), usedAt: null });
    const minutes = (saved.expiresAt.getTime() - Date.now()) / 60_000;
    expect(minutes).toBeGreaterThan(29);
    expect(minutes).toBeLessThanOrEqual(30);
  });

  it('responde igual quando o e-mail não tem conta ou a conta está bloqueada', async () => {
    await createUser(prisma, { email: 'bloqueada@example.com', status: 'BLOQUEADO' });
    const comConta = await forgot(ana.email);
    for (const email of ['ninguem@example.com', 'bloqueada@example.com']) {
      const resposta = await forgot(email);
      expect(resposta.status).toBe(comConta.status);
      expect(resposta.text).toBe(comConta.text);
    }
    await vi.waitFor(() => expect(sent).toHaveLength(1));
    await new Promise((resolve) => setTimeout(resolve, 100)); // tempo para um e-mail a mais
    expect(sent.map(({ to }) => to)).toEqual([ana.email]);
  });

  it('responde igual quando o servidor de e-mail está fora do ar', async () => {
    const send = vi.fn().mockRejectedValue(new Error('caiu'));
    const semCorreio = createTestApp({ prisma, mailer: { send } });
    const resposta = await request(semCorreio)
      .post('/api/v1/auth/forgot-password')
      .send({ email: ana.email });
    expect(resposta.status).toBe(202);
    await vi.waitFor(() => expect(send).toHaveBeenCalledOnce());
  });

  it('responde sem esperar o e-mail sair, porque a demora contaria que a conta existe', async () => {
    const send = () => new Promise<void>(() => {}); // nunca termina
    const correioLento = createTestApp({ prisma, mailer: { send } });
    const resposta = await request(correioLento)
      .post('/api/v1/auth/forgot-password')
      .send({ email: ana.email });
    expect(resposta.status).toBe(202);
  });

  it('recusa um e-mail malformado', async () => {
    expect((await forgot('ana')).status).toBe(422);
  });
});

describe('POST /auth/reset-password', () => {
  it('troca a senha', async () => {
    const resposta = await reset(await askForToken());
    expect(resposta.status).toBe(204);
    expect((await login(ANTIGA)).status).toBe(401);
    expect((await login(NOVA)).status).toBe(200);
  });

  it('encerra a sessão em todos os aparelhos', async () => {
    const cookie = (await login(ANTIGA)).get('Set-Cookie') ?? [];
    await reset(await askForToken());
    const resposta = await request(app).post('/api/v1/auth/refresh').set('Cookie', cookie);
    expect(resposta.status).toBe(401);
  });

  it('não deixa escapar uma sessão que está sendo renovada no mesmo instante', async () => {
    const cookie = (await login(ANTIGA)).get('Set-Cookie') ?? [];
    const token = await askForToken();
    // A troca chega primeiro à fila, e a renovação entra atrás dela.
    const renew = async () => {
      await new Promise((resolve) => setTimeout(resolve, 600));
      return request(app).post('/api/v1/auth/refresh').set('Cookie', cookie);
    };
    const respostas = await holdingRow(prisma, 'users', ana.id, () => [reset(token), renew()]);
    expect(respostas.map(({ status }) => status)).toEqual([204, 401]);
    expect(await prisma.refreshToken.count({ where: { revokedAt: null } })).toBe(0);
  });

  it('não deixa entrar com a senha antiga no instante em que ela é trocada', async () => {
    const token = await askForToken();
    // O login confere a senha antiga, que ainda vale, e só então entra na fila atrás da troca.
    const lateLogin = async () => {
      await new Promise((resolve) => setTimeout(resolve, 600));
      return login(ANTIGA);
    };
    const respostas = await holdingRow(prisma, 'users', ana.id, () => [reset(token), lateLogin()]);
    expect(respostas.map(({ status }) => status)).toEqual([204, 401]);
    expect(await prisma.refreshToken.count({ where: { revokedAt: null } })).toBe(0);
  });

  const expectInvalid = async (token: string) => {
    const resposta = await reset(token, 'senha-do-ladrao-1');
    expect(resposta.status).toBe(400);
    expect(resposta.body.error.code).toBe('INVALID_RESET_LINK');
  };

  it('aceita cada link uma vez só', async () => {
    const token = await askForToken();
    await reset(token);
    await expectInvalid(token);
    expect((await login(NOVA)).status).toBe(200);
  });

  it('aceita só um de dois cliques que chegam juntos', async () => {
    const token = await askForToken();
    const respostas = await holdingRow(prisma, 'users', ana.id, () => [reset(token), reset(token)]);
    expect(respostas.map(({ status }) => status).sort()).toEqual([204, 400]);
  });

  it('cancela os outros links da pessoa quando um é usado', async () => {
    const primeiro = await askForToken();
    await reset(await askForToken());
    await expectInvalid(primeiro);
  });

  it('recusa um link vencido e um inventado', async () => {
    const token = await askForToken();
    await prisma.passwordReset.updateMany({ data: { expiresAt: new Date(Date.now() - 1) } });
    await expectInvalid(token);
    await expectInvalid('inventado');
  });

  it('recusa quem foi bloqueado depois de pedir o link', async () => {
    const token = await askForToken();
    await prisma.user.updateMany({ data: { status: 'BLOQUEADO' } });
    const resposta = await reset(token);
    expect(resposta.status).toBe(403);
    expect(resposta.body.error.code).toBe('ACCOUNT_BLOCKED');
  });

  it('cobra da senha nova as regras do cadastro, sem gastar o link', async () => {
    const token = await askForToken();
    const resposta = await reset(token, 'curta');
    expect(resposta.status).toBe(422);
    expect(resposta.body.error.details[0].field).toBe('password');
    expect((await reset(token)).status).toBe(204);
  });
});

it('não existe quando a API está sem servidor de e-mail', async () => {
  const semEmail = createTestApp({ prisma, mailer: null });
  for (const path of ['forgot-password', 'reset-password']) {
    const resposta = await request(semEmail).post(`/api/v1/auth/${path}`).send({});
    expect(resposta.status).toBe(404);
  }
});
