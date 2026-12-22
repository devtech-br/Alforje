import { expect, it } from 'vitest';
import { findDocProblem } from './check-docs.ts';

const districts = (body: unknown, status = 200) =>
  findDocProblem('GET', '/api/v1/districts?a=1', status, JSON.stringify(body));
const erro = (code: string) => ({ error: { code, message: 'x', details: [] } });

it('aceita uma resposta igual à documentação', () => {
  expect(districts({ districts: [] })).toBeNull();
});

it('percebe um campo a mais, um a menos e um código que ninguém descreveu', () => {
  expect(districts({ districts: [], total: 0 })).toContain('total');
  expect(districts({})).toContain('districts');
  expect(districts(erro('CART_FULL'), 409)).toContain('CART_FULL');
  expect(districts({ districts: [] }, 201)).toContain('201');
});

it('deixa passar os erros que valem para qualquer rota', () => {
  expect(districts(erro('INTERNAL_ERROR'), 500)).toBeNull();
});
