// No Alforje, todo valor em dinheiro é guardado em CENTAVOS, como número inteiro.
// Por quê? Números com vírgula (ponto flutuante) erram contas simples:
// 0.1 + 0.2 dá 0.30000000000000004. Com centavos inteiros, 10 + 20 dá 30, sempre.

const brl = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });

/**
 * Converte centavos (inteiro) para texto em reais.
 * Exemplo: formatCents(1250) devolve "R$ 12,50".
 */
export function formatCents(cents: number): string {
  if (!Number.isSafeInteger(cents)) {
    throw new TypeError(`Valor em centavos precisa ser um número inteiro. Recebido: ${cents}`);
  }
  // O Intl usa um espaço "não separável" (U+00A0) depois do "R$".
  // Trocamos por um espaço comum para o texto ficar previsível em testes e logs.
  // "cents + 0" transforma -0 em 0, para não aparecer "-R$ 0,00".
  return brl.format((cents + 0) / 100).replace(/\u00a0/g, ' ');
}
