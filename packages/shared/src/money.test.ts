import { describe, expect, it } from 'vitest';
import { formatCents } from './money.ts';

describe('formatCents', () => {
  it('formata centavos em reais', () => {
    expect(formatCents(1250)).toBe('R$ 12,50');
  });

  it('formata zero', () => {
    expect(formatCents(0)).toBe('R$ 0,00');
  });

  it('usa ponto como separador de milhar', () => {
    expect(formatCents(123456789)).toBe('R$ 1.234.567,89');
  });

  it('não mostra sinal em zero negativo', () => {
    expect(formatCents(-0)).toBe('R$ 0,00');
  });

  it('formata valores negativos (estornos)', () => {
    expect(formatCents(-500)).toBe('-R$ 5,00');
  });

  it('recusa valor com casas decimais', () => {
    expect(() => formatCents(12.5)).toThrow(TypeError);
  });

  it('recusa NaN', () => {
    expect(() => formatCents(Number.NaN)).toThrow(TypeError);
  });
});
