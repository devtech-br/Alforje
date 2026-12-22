/**
 * Um sorteio que pode ser repetido: a mesma semente dá sempre a mesma sequência.
 * É assim que todo mundo recebe a mesma cidade, com as mesmas lojas e os mesmos pedidos.
 * Nunca use para senhas ou tokens: quem conhece a semente adivinha tudo.
 */
export function createRandom(seed: number) {
  let state = seed;

  // Algoritmo mulberry32: embaralha os bits de um contador. Não é preciso entender a conta.
  function next(): number {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32;
  }

  const int = (min: number, max: number) => min + Math.floor(next() * (max - min + 1));

  function pick<T>(list: readonly T[]): T {
    const item = list[int(0, list.length - 1)];
    if (item === undefined) throw new Error('não dá para sortear de uma lista vazia');
    return item;
  }

  function sample<T>(list: readonly T[], amount: number): T[] {
    const rest = [...list];
    const chosen: T[] = [];
    while (chosen.length < amount && rest.length > 0) {
      chosen.push(...rest.splice(int(0, rest.length - 1), 1));
    }
    return chosen;
  }

  /** Um id no formato UUID versão 4: dígitos sorteados, com o "4" e o "8" em lugares fixos. */
  function uuid(): string {
    const hex = Array.from({ length: 32 }, () => int(0, 15).toString(16));
    hex[12] = '4';
    hex[16] = '8';
    return hex.join('').replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, '$1-$2-$3-$4-$5');
  }

  return {
    /** Inteiro de min a max, incluindo os dois. */
    int,
    /** Um item da lista. */
    pick,
    /** Alguns itens da lista, sem repetir. */
    sample,
    /** Verdadeiro em "percent" por cento das vezes. */
    chance: (percent: number) => next() * 100 < percent,
    uuid,
  };
}

export type Random = ReturnType<typeof createRandom>;
