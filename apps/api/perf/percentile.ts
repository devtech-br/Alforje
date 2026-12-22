/**
 * O percentil: percentile(tempos, 95) é o tempo que 95% das respostas não passam. Diz mais que
 * a média, que esconde as respostas lentas no meio das rápidas.
 */
export function percentile(values: number[], percent: number): number {
  const sorted = values.toSorted((a, b) => a - b);
  const value = sorted[Math.ceil((percent / 100) * sorted.length) - 1];
  if (value === undefined) throw new Error('Nenhum valor para medir.');
  return value;
}
