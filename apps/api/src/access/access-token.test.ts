import { SignJWT, UnsecuredJWT } from 'jose';
import { afterEach, expect, it, vi } from 'vitest';
import { signAccessToken, verifyAccessToken } from './access-token.ts';

const SECRET = 'um-segredo-de-teste-com-mais-de-32-letras';
const ana = { id: '6a4e8f0c-0f0e-4a53-9c57-3b1f0d6c2a11', role: 'CUSTOMER' } as const;

afterEach(() => vi.useRealTimers());

it('devolve quem é a pessoa e o papel dela', async () => {
  const token = await signAccessToken(ana, SECRET);
  expect(await verifyAccessToken(token, SECRET)).toEqual(ana);
});

it('vale por 15 minutos', async () => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2027-01-10T12:00:00Z') });
  const token = await signAccessToken(ana, SECRET);
  vi.setSystemTime(new Date('2027-01-10T12:14:59Z'));
  expect(await verifyAccessToken(token, SECRET)).toEqual(ana);
  vi.setSystemTime(new Date('2027-01-10T12:15:00Z'));
  expect(await verifyAccessToken(token, SECRET)).toBeNull();
});

it('recusa um token assinado com outro segredo', async () => {
  const token = await signAccessToken(ana, 'outro-segredo-tambem-com-mais-de-32-letras');
  expect(await verifyAccessToken(token, SECRET)).toBeNull();
});

it('recusa um token com o conteúdo trocado', async () => {
  const [header, , signature] = (await signAccessToken(ana, SECRET)).split('.');
  const conteudo = { sub: ana.id, role: 'ADMIN', exp: 4_000_000_000 };
  const trocado = Buffer.from(JSON.stringify(conteudo)).toString('base64url');
  expect(await verifyAccessToken(`${header}.${trocado}.${signature}`, SECRET)).toBeNull();
});

it('recusa um token sem assinatura', async () => {
  const token = new UnsecuredJWT({ role: 'ADMIN' })
    .setSubject(ana.id)
    .setExpirationTime('15m')
    .encode();
  expect(await verifyAccessToken(token, SECRET)).toBeNull();
});

it('recusa um token sem prazo ou com um papel que não existe', async () => {
  const assinar = (token: SignJWT) =>
    token
      .setProtectedHeader({ alg: 'HS256' })
      .setSubject(ana.id)
      .sign(new TextEncoder().encode(SECRET));
  const semPrazo = await assinar(new SignJWT({ role: 'CUSTOMER' }));
  const papelErrado = await assinar(new SignJWT({ role: 'CHEFE' }).setExpirationTime('15m'));
  expect(await verifyAccessToken(semPrazo, SECRET)).toBeNull();
  expect(await verifyAccessToken(papelErrado, SECRET)).toBeNull();
});

it('recusa um texto qualquer', async () => {
  expect(await verifyAccessToken('isto-nao-e-um-token', SECRET)).toBeNull();
});
