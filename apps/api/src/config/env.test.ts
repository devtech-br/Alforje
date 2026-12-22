import { expect, it } from 'vitest';
import { readEnv } from './env.ts';

const DATABASE_URL = 'postgresql://usuario:senha@localhost:5432/banco';

it('usa os valores padrão quando só o banco foi informado', () => {
  expect(readEnv({ DATABASE_URL })).toEqual({
    DATABASE_URL,
    HOST: '127.0.0.1',
    PORT: 3000,
    LOG_LEVEL: 'info',
  });
});

it('converte a porta para número', () => {
  expect(readEnv({ DATABASE_URL, PORT: '4000' }).PORT).toBe(4000);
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
  expect(() => readEnv({ DATABASE_URL, HOST: '' })).toThrow(/HOST/);
  expect(() => readEnv({ DATABASE_URL, HOST: '  ' })).toThrow(/HOST/);
});
