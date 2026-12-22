import { expect, it } from 'vitest';
import { createRandom } from './random.ts';

it('repete a mesma sequência para a mesma semente', () => {
  const sequencia = (semente: number) => {
    const random = createRandom(semente);
    return [random.int(1, 1000), random.uuid(), random.pick(['a', 'b', 'c']), random.int(1, 1000)];
  };
  expect(sequencia(1)).toEqual(sequencia(1));
  expect(sequencia(1)).not.toEqual(sequencia(2));
});

it('sorteia inteiros incluindo as duas pontas', () => {
  const random = createRandom(1);
  const sorteados = new Set(Array.from({ length: 200 }, () => random.int(1, 3)));
  expect([...sorteados].sort()).toEqual([1, 2, 3]);
});

it('gera ids no formato UUID', () => {
  expect(createRandom(1).uuid()).toMatch(
    /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/,
  );
});

it('sorteia itens sem repetir e sem mexer na lista original', () => {
  const lista = [1, 2, 3, 4, 5];
  const sorteados = createRandom(1).sample(lista, 3);
  expect(new Set(sorteados).size).toBe(3);
  expect(lista).toEqual([1, 2, 3, 4, 5]);
});
