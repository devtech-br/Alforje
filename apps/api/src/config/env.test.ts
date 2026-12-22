import { expect, it } from 'vitest';
import { readDatabaseEnv, readEnv } from './env.ts';

const DATABASE_URL = 'postgresql://usuario:senha@localhost:5432/banco';
const JWT_SECRET = 'um-segredo-de-teste-com-mais-de-32-letras';
const MINIMO = { DATABASE_URL, JWT_SECRET };

it('usa os valores padrão quando só o obrigatório foi informado', () => {
  expect(readEnv(MINIMO)).toEqual({
    DATABASE_URL,
    JWT_SECRET,
    COOKIE_SECURE: true,
    HOST: '127.0.0.1',
    PORT: 3000,
    LOG_LEVEL: 'info',
    UPLOAD_DIR: 'uploads',
    SITE_URL: 'http://localhost:5173',
    CLIENT_IP_HEADER: '',
    SMTP_HOST: '',
    SMTP_PORT: 1025,
  });
});

it('recusa uma pasta de imagens vazia', () => {
  expect(() => readEnv({ ...MINIMO, UPLOAD_DIR: ' ' })).toThrow(/UPLOAD_DIR/);
});

it('converte a porta para número', () => {
  expect(readEnv({ ...MINIMO, PORT: '4000' }).PORT).toBe(4000);
});

it('diz qual variável está faltando', () => {
  expect(() => readEnv({})).toThrow(/DATABASE_URL/);
});

it('não mostra o valor errado, que pode ser um segredo', () => {
  let mensagem = '';
  try {
    readEnv({ DATABASE_URL: 'minha-senha-secreta', PORT: 'abc' });
  } catch (erro) {
    mensagem = String(erro);
  }
  expect(mensagem).toContain('DATABASE_URL');
  expect(mensagem).toContain('PORT');
  expect(mensagem).not.toContain('minha-senha-secreta');
});

it('recusa HOST vazio, que abriria a API para toda a rede', () => {
  expect(() => readEnv({ ...MINIMO, HOST: '' })).toThrow(/HOST/);
  expect(() => readEnv({ ...MINIMO, HOST: '  ' })).toThrow(/HOST/);
});

it('recusa um segredo curto, que alguém poderia adivinhar', () => {
  expect(() => readEnv({ DATABASE_URL })).toThrow(/JWT_SECRET/);
  expect(() => readEnv({ DATABASE_URL, JWT_SECRET: 'curto' })).toThrow(/JWT_SECRET/);
});

it('entende "false" como falso no COOKIE_SECURE', () => {
  expect(readEnv({ ...MINIMO, COOKIE_SECURE: 'false' }).COOKIE_SECURE).toBe(false);
  expect(() => readEnv({ ...MINIMO, COOKIE_SECURE: 'talvez' })).toThrow(/COOKIE_SECURE/);
});

it('recusa o segredo de exemplo fora do computador do leitor', () => {
  const exemplo = { DATABASE_URL, JWT_SECRET: 'segredo-de-exemplo-so-para-o-seu-computador' };
  expect(readEnv({ ...exemplo, COOKIE_SECURE: 'false' }).JWT_SECRET).toBe(exemplo.JWT_SECRET);
  expect(() => readEnv({ ...exemplo, COOKIE_SECURE: 'true' })).toThrow(/JWT_SECRET/);
});

it('deixa os comandos do banco rodarem sem o segredo do login, que eles não usam', () => {
  expect(readDatabaseEnv({ DATABASE_URL })).toEqual({ DATABASE_URL, LOG_LEVEL: 'info' });
  expect(() => readDatabaseEnv({})).toThrow(/DATABASE_URL/);
});

it('guarda só o começo do endereço do site, sem a barra do fim', () => {
  const siteUrl = (SITE_URL: string) => readEnv({ ...MINIMO, SITE_URL }).SITE_URL;
  expect(siteUrl('https://alforje.example/')).toBe('https://alforje.example');
  expect(() => siteUrl('alforje.example')).toThrow(/SITE_URL/);
  expect(() => siteUrl('javascript:alert(1)')).toThrow(/SITE_URL/);
});
