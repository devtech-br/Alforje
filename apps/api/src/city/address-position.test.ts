import { expect, it } from 'vitest';
import { addressPosition } from './address-position.ts';

const centro = { x: 6, y: 6 };

it('põe o mesmo endereço sempre no mesmo ponto', () => {
  const posicao = addressPosition(centro, 'Rua das Flores', '10');
  expect(addressPosition(centro, 'Rua das Flores', '10')).toEqual(posicao);
});

it('ignora maiúsculas, acentos e espaços a mais', () => {
  expect(addressPosition(centro, '  RUA  São João ', '10 ')).toEqual(
    addressPosition(centro, 'rua sao joao', '10'),
  );
});

it('separa rua e número: "Rua 1", 12 não é "Rua 11", 2', () => {
  expect(addressPosition(centro, 'Rua 1', '12')).not.toEqual(
    addressPosition(centro, 'Rua 11', '2'),
  );
});

it('nunca sai mais de 0,5 km do centro do bairro', () => {
  const posicoes = Array.from({ length: 500 }, (_, i) => addressPosition(centro, 'Rua A', `${i}`));
  for (const { x, y } of posicoes) {
    expect(Math.abs(x - centro.x)).toBeLessThanOrEqual(0.5);
    expect(Math.abs(y - centro.y)).toBeLessThanOrEqual(0.5);
  }
  expect(new Set(posicoes.map(({ x }) => x)).size).toBeGreaterThan(100); // espalha de verdade
});
