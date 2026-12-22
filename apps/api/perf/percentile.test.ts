import { expect, it } from 'vitest';
import { percentile } from './percentile.ts';

it('acha o tempo que 95% das respostas não passam', () => {
  const umACem = Array.from({ length: 100 }, (_, i) => 100 - i); // fora de ordem, de propósito
  expect(percentile(umACem, 95)).toBe(95);
  expect(percentile(umACem, 100)).toBe(100);
  expect(percentile([7], 95)).toBe(7);
});

it('não inventa um resultado sem nenhuma resposta', () => {
  expect(() => percentile([], 95)).toThrow();
});
