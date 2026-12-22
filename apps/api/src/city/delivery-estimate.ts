// As contas de distância, taxa e tempo de entrega.
//
// A cidade é inventada e plana: x e y são quilômetros, e a distância é uma linha reta.
// A distância vira um número inteiro (décimos de km) antes de entrar na conta do
// dinheiro, porque números com vírgula erram contas simples.

export type Point = { x: number; y: number };

const BASE_FEE_CENTS = 400;
const FEE_CENTS_PER_TENTH_KM = 15;
const MINUTES_PER_KM = 3;

/** Distância em linha reta (teorema de Pitágoras), em décimos de km: 5 km = 50. */
export function distanceTenthsKm(from: Point, to: Point): number {
  return Math.round(Math.hypot(to.x - from.x, to.y - from.y) * 10);
}

export function isWithinRadius(tenthsKm: number, radiusKm: number): boolean {
  return tenthsKm <= radiusKm * 10;
}

/** R$ 4,00 fixos mais R$ 1,50 por km, arredondado para os 10 centavos de cima. */
export function deliveryFeeCents(tenthsKm: number): number {
  return Math.ceil((BASE_FEE_CENTS + FEE_CENTS_PER_TENTH_KM * tenthsKm) / 10) * 10;
}

/** Tempo de preparo mais 3 minutos por km, arredondado para o minuto de cima. */
export function etaMinutes(avgPrepMinutes: number, tenthsKm: number): number {
  return avgPrepMinutes + Math.ceil((MINUTES_PER_KM * tenthsKm) / 10);
}
