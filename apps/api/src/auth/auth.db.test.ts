import { createHash } from 'node:crypto';
import { hashSync } from 'bcryptjs';
import request, { type Response } from 'supertest';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createTestApp } from '../../test/app.ts';
import { clearDatabase, openTestDatabase } from '../../test/database.ts';
import { createUser } from '../../test/factories/index.ts';

const { prisma, close } = openTestDatabase();
const app = createTestApp({ prisma });
const PASSWORD = 'segredo123';
const PASSWORD_HASH = hashSync(PASSWORD, 4); // custo baixo, só para o teste ser rápido
const ANA = { name: 'Ana Souza', email: 'ana@example.com', password: PASSWORD };

beforeEach(() => clearDatabase(prisma));
afterAll(close);

const register = (body: object) => request(app).post('/api/v1/auth/register').send(body);
const login = (email: string, password = PASSWORD) =>
  request(app).post('/api/v1/auth/login').send({ email, password });
const refresh = (cookie: string) => request(app).post('/api/v1/auth/refresh').set('Cookie', cookie);
const logout = (cookie: string) => request(app).post('/api/v1/auth/logout').set('Cookie', cookie);
const createAna = (data = {}) =>
  createUser(prisma, { email: ANA.email, passwordHash: PASSWORD_HASH, ...data });

/** O cabeçalho Set-Cookie inteiro, com as proteções. */
const setCookie = (resposta: Response) => resposta.get('Set-Cookie')?.[0] ?? '';
/** Só "nome=valor", que é o que o navegador manda de volta. */
const cookieOf = (resposta: Response) => setCookie(resposta).split(';')[0] ?? '';
const fields = (resposta: Response) =>
  resposta.body.error.details.map((detalhe: { field: string }) => detalhe.field);

/** Faz de conta que os tokens já encerrados foram encerrados há um minuto. */
const ageRevokedTokens = () =>
  prisma.refreshToken.updateMany({
    where: { revokedAt: { not: null } },
    data: { revokedAt: new Date(Date.now() - 60_000) },
  });

/** Trava os tokens no banco, dispara as requisições e só solta quando todas estão na fila. */
async function holdingTokens(send: () => PromiseLike<Response>[]): Promise<Response[]> {
  let respostas: Promise<Response[]> | undefined;
  await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM refresh_tokens FOR UPDATE`;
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

describe('POST /auth/register', () => {
  it('cria a conta e já deixa a pessoa dentro', async () => {
    const resposta = await register(ANA);
    expect(resposta.status).toBe(201);
    expect(resposta.body).toEqual({
      accessToken: expect.any(String),
      user: { id: expect.any(String), name: ANA.name, email: ANA.email, role: 'CUSTOMER' },
    });
    expect(cookieOf(resposta)).toMatch(/^refresh_token=.+/);
  });

  it('guarda o hash, e não a senha', async () => {
    await register(ANA);
    const ana = await prisma.user.findUniqueOrThrow({ where: { email: ANA.email } });
    expect(ana.passwordHash).toMatch(/^\$2b\$10\$/);
  });

  it('só cria cliente, mesmo que peçam outro papel', async () => {
    const resposta = await register({ ...ANA, role: 'ADMIN' });
    expect(resposta.body.user.role).toBe('CUSTOMER');
  });

  it('guarda o e-mail em minúsculas e sem espaços em volta', async () => {
    const resposta = await register({ ...ANA, email: '  Ana@Example.COM ' });
    expect(resposta.body.user.email).toBe('ana@example.com');
  });

  it('recusa um e-mail que já tem conta', async () => {
    await createAna();
    const resposta = await register({ ...ANA, email: 'ANA@example.com' });
    expect(resposta.status).toBe(409);
    expect(resposta.body.error.code).toBe('EMAIL_ALREADY_USED');
  });

  it('cria uma conta só quando dois cadastros iguais chegam juntos', async () => {
    const respostas = await Promise.all([register(ANA), register(ANA)]);
    expect(respostas.map(({ status }) => status).sort()).toEqual([201, 409]);
  });

  it('diz todos os campos que estão errados, em português', async () => {
    const resposta = await register({});
    expect(resposta.status).toBe(422);
    expect(resposta.body.error.code).toBe('VALIDATION_ERROR');
    expect(fields(resposta)).toEqual(['name', 'email', 'password']);
    expect(resposta.text).not.toContain('Invalid');
  });

  it.each([
    ['com menos de 8 caracteres', 'abc1234'],
    ['sem número', 'abcdefgh'],
    ['sem letra', '12345678'],
    // O bcrypt só lê os primeiros 72 bytes: o resto da senha não valeria nada.
    ['com mais de 72 bytes', `a1${'é'.repeat(36)}`],
  ])('recusa senha %s', async (_caso, password) => {
    const resposta = await register({ ...ANA, password });
    expect(resposta.status).toBe(422);
    expect(fields(resposta)).toEqual(['password']);
  });

  it.each([
    ['e-mail malformado', { email: 'ana@' }, 'email'],
    ['nome vazio', { name: '   ' }, 'name'],
    ['nome longo demais', { name: 'a'.repeat(121) }, 'name'],
    ['caractere que o banco não aceita', { name: 'Ana\u0000' }, 'name'],
  ])('recusa %s', async (_caso, troca, campo) => {
    const resposta = await register({ ...ANA, ...troca });
    expect(resposta.status).toBe(422);
    expect(fields(resposta)).toEqual([campo]);
  });

  it.each([
    ['uma lista', '[]'],
    ['um texto', '"oi"'],
    ['nada', undefined],
  ])('recusa um corpo que é %s', async (_caso, corpo) => {
    const resposta = await request(app)
      .post('/api/v1/auth/register')
      .set('Content-Type', 'application/json')
      .send(corpo);
    expect([400, 422]).toContain(resposta.status);
  });
});

describe('POST /auth/login', () => {
  it('entra com o e-mail e a senha certos', async () => {
    const ana = await createAna({ name: 'Ana', role: 'STORE_OWNER' });
    const resposta = await login('ANA@example.com');
    expect(resposta.status).toBe(200);
    expect(resposta.body.user).toEqual({
      id: ana.id,
      name: 'Ana',
      email: ANA.email,
      role: 'STORE_OWNER',
    });
  });

  it('dá a mesma resposta para senha errada e para e-mail sem conta', async () => {
    // Se fossem diferentes, daria para descobrir quem tem conta aqui.
    await createAna();
    const senhaErrada = await login(ANA.email, 'outra1234');
    const semConta = await login('ninguem@example.com');
    expect(senhaErrada.status).toBe(401);
    expect(senhaErrada.body.error.code).toBe('INVALID_CREDENTIALS');
    expect(semConta.status).toBe(401);
    expect(semConta.body).toEqual(senhaErrada.body);
  });

  it('só conta que a conta está bloqueada para quem sabe a senha', async () => {
    await createAna({ status: 'BLOQUEADO' });
    const certa = await login(ANA.email);
    expect(certa.status).toBe(403);
    expect(certa.body.error.code).toBe('ACCOUNT_BLOCKED');
    expect((await login(ANA.email, 'outra1234')).status).toBe(401);
  });

  it('protege o cookie e não deixa a resposta ficar guardada em cache', async () => {
    await createAna();
    const resposta = await login(ANA.email);
    const cookie = setCookie(resposta);
    expect(cookie).toContain('HttpOnly');
    expect(cookie).toContain('Secure');
    expect(cookie).toContain('SameSite=Strict');
    expect(cookie).toContain('Path=/api/v1/auth');
    expect(cookie).toMatch(/Max-Age=604800;/); // 7 dias, em segundos
    expect(resposta.get('Cache-Control')).toBe('no-store');
  });

  it('abre uma sessão de 7 dias', async () => {
    await createAna();
    await login(ANA.email);
    const { expiresAt } = await prisma.refreshToken.findFirstOrThrow();
    const dias = (expiresAt.getTime() - Date.now()) / (24 * 60 * 60_000);
    expect(dias).toBeCloseTo(7, 2);
  });

  it('não aceita a senha certa com texto sobrando depois dos 72 bytes', async () => {
    const senha = `a1${'x'.repeat(70)}`;
    await createAna({ passwordHash: hashSync(senha, 4) });
    expect((await login(ANA.email, senha)).status).toBe(200);
    expect((await login(ANA.email, `${senha}sobra`)).status).toBe(401);
  });

  it('manda o cookie sem o Secure quando a configuração pede', async () => {
    await createAna();
    const local = createTestApp({ prisma, secureCookie: false });
    const resposta = await request(local)
      .post('/api/v1/auth/login')
      .send({ email: ANA.email, password: PASSWORD });
    expect(setCookie(resposta)).toContain('HttpOnly');
    expect(setCookie(resposta)).not.toContain('Secure');
  });

  it('guarda no banco só o hash do refresh token', async () => {
    await createAna();
    const token = cookieOf(await login(ANA.email)).split('=')[1] ?? '';
    const guardado = await prisma.refreshToken.findFirstOrThrow();
    expect(guardado.tokenHash).toBe(createHash('sha256').update(token).digest('hex'));
  });
});

describe('POST /auth/refresh', () => {
  it('troca o refresh token e entrega um token de acesso novo', async () => {
    await createAna();
    const primeiro = cookieOf(await login(ANA.email));
    const resposta = await refresh(primeiro);
    expect(resposta.status).toBe(200);
    expect(resposta.body).toMatchObject({
      accessToken: expect.any(String),
      user: { email: ANA.email },
    });
    expect(cookieOf(resposta)).toMatch(/^refresh_token=.+/);
    expect(cookieOf(resposta)).not.toBe(primeiro);
  });

  it('anota qual token entrou no lugar do antigo', async () => {
    await createAna();
    await refresh(cookieOf(await login(ANA.email)));
    const antigo = await prisma.refreshToken.findFirstOrThrow({
      where: { revokedAt: { not: null } },
    });
    const novo = await prisma.refreshToken.findFirstOrThrow({ where: { revokedAt: null } });
    expect(antigo.replacedById).toBe(novo.id);
  });

  it('dá só um token novo quando duas abas renovam juntas, sem derrubar a sessão', async () => {
    await createAna();
    const cookie = cookieOf(await login(ANA.email));
    // O teste segura a linha do token no banco até as duas requisições estarem esperando
    // por ela. Assim, elas chegam juntas de verdade, e não por sorte.
    const respostas = await holdingTokens(() => [refresh(cookie), refresh(cookie)]);
    expect(respostas.map(({ status }) => status).sort()).toEqual([200, 401]);
    const boa = respostas.find(({ status }) => status === 200);
    expect((await refresh(cookieOf(boa as Response))).status).toBe(200);
  });

  it('encerra todas as sessões quando um token já trocado reaparece mais tarde', async () => {
    // Se o token antigo voltou, alguém tem uma cópia dele. Não dá para saber quem é o dono.
    await createAna();
    const roubado = cookieOf(await login(ANA.email));
    const atual = cookieOf(await refresh(roubado));
    await ageRevokedTokens();
    expect((await refresh(roubado)).status).toBe(401);
    expect((await refresh(atual)).status).toBe(401);
  });

  it('recusa um token vencido', async () => {
    await createAna();
    const cookie = cookieOf(await login(ANA.email));
    await prisma.refreshToken.updateMany({ data: { expiresAt: new Date(Date.now() - 1) } });
    const resposta = await refresh(cookie);
    expect(resposta.status).toBe(401);
    expect(resposta.body.error.code).toBe('SESSION_EXPIRED');
  });

  it('recusa quem foi bloqueado depois de entrar', async () => {
    await createAna();
    const cookie = cookieOf(await login(ANA.email));
    await prisma.user.updateMany({ data: { status: 'BLOQUEADO' } });
    expect((await refresh(cookie)).status).toBe(403);
    // O token não foi trocado: se a conta for liberada, a sessão continua de onde estava.
    await prisma.user.updateMany({ data: { status: 'ATIVO' } });
    expect((await refresh(cookie)).status).toBe(200);
  });

  it('usa o papel atual da pessoa, e não o de quando ela entrou', async () => {
    await createAna();
    const cookie = cookieOf(await login(ANA.email));
    await prisma.user.updateMany({ data: { role: 'COURIER' } });
    expect((await refresh(cookie)).body.user.role).toBe('COURIER');
  });

  it.each(['', 'refresh_token=', 'refresh_token=inventado', 'refresh_token=j:{"a":1}'])(
    'recusa um cookie que não é de uma sessão (%s)',
    async (cookie) => {
      const resposta = await refresh(cookie);
      expect(resposta.status).toBe(401);
      expect(resposta.body.error.code).toBe('SESSION_EXPIRED');
    },
  );
});

describe('POST /auth/logout', () => {
  it('encerra a sessão e apaga o cookie', async () => {
    await createAna();
    const cookie = cookieOf(await login(ANA.email));
    const resposta = await logout(cookie);
    expect(resposta.status).toBe(204);
    // O navegador só apaga se o caminho for o mesmo de quando o cookie foi criado.
    expect(setCookie(resposta)).toMatch(/^refresh_token=;.*Path=\/api\/v1\/auth/);
    expect((await refresh(cookie)).status).toBe(401);
  });

  it('não mexe na sessão que a pessoa tem em outro aparelho', async () => {
    await createAna();
    const celular = cookieOf(await login(ANA.email));
    const notebook = cookieOf(await login(ANA.email));
    await logout(celular);
    await ageRevokedTokens();
    await refresh(celular); // nem se o cookie antigo for usado de novo, muito depois
    expect((await refresh(notebook)).status).toBe(200);
  });

  it('encerra a sessão mesmo que o token deste aparelho já tenha sido trocado', async () => {
    // Acontece quando alguém copiou o cookie e renovou antes do dono.
    await createAna();
    const antigo = cookieOf(await login(ANA.email));
    const trocado = cookieOf(await refresh(antigo));
    const maisNovo = cookieOf(await refresh(trocado));
    await logout(antigo);
    expect((await refresh(maisNovo)).status).toBe(401);
  });

  it('encerra a sessão mesmo que uma renovação chegue no mesmo instante', async () => {
    await createAna();
    const cookie = cookieOf(await login(ANA.email));
    await holdingTokens(() => [refresh(cookie), logout(cookie)]);
    expect(await prisma.refreshToken.count({ where: { revokedAt: null } })).toBe(0);
  });

  it('funciona também para quem já saiu', async () => {
    expect((await request(app).post('/api/v1/auth/logout')).status).toBe(204);
  });
});

describe('GET /me', () => {
  const me = (token: string) =>
    request(app).get('/api/v1/me').set('Authorization', `Bearer ${token}`);

  it('mostra os dados de quem está usando a API, sem o hash da senha', async () => {
    await createAna({ name: 'Ana' });
    const { accessToken, user } = (await login(ANA.email)).body;
    const resposta = await me(accessToken);
    expect(resposta.status).toBe(200);
    expect(resposta.body).toEqual({ user });
    expect(resposta.text).not.toContain('$2b$');
  });

  it('responde 401 sem token', async () => {
    const resposta = await request(app).get('/api/v1/me');
    expect(resposta.status).toBe(401);
    expect(resposta.body.error.code).toBe('UNAUTHENTICATED');
  });

  it('responde 403 quando a conta foi bloqueada depois do login', async () => {
    await createAna();
    const { accessToken } = (await login(ANA.email)).body;
    await prisma.user.updateMany({ data: { status: 'BLOQUEADO' } });
    expect((await me(accessToken)).status).toBe(403);
  });

  it('responde 401 quando a conta não existe mais', async () => {
    const ana = await createAna();
    const { accessToken } = (await login(ANA.email)).body;
    await prisma.user.delete({ where: { id: ana.id } });
    expect((await me(accessToken)).status).toBe(401);
  });
});
