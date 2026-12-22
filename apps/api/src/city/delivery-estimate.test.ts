import { describe, expect, it } from 'vitest';
import {
  deliveryFeeCents,
  distanceTenthsKm,
  etaMinutes,
  isWithinRadius,
} from './delivery-estimate.ts';

describe('distância', () => {
  it('é a reta entre os dois pontos, em décimos de km', () => {
    expect(distanceTenthsKm({ x: 0, y: 0 }, { x: 3, y: 4 })).toBe(50);
  });
  it('é arredondada para o décimo mais próximo', () => {
    expect(distanceTenthsKm({ x: 0, y: 0 }, { x: 1.24, y: 0 })).toBe(12);
    expect(distanceTenthsKm({ x: 0, y: 0 }, { x: 1.26, y: 0 })).toBe(13);
  });
});

describe('raio de entrega', () => {
  it('entrega exatamente no limite e recusa logo depois', () => {
    expect(isWithinRadius(50, 5)).toBe(true);
    expect(isWithinRadius(51, 5)).toBe(false);
  });
});

describe('taxa', () => {
  it('é de R$ 4,00 mais R$ 1,50 por km', () => {
    expect(deliveryFeeCents(0)).toBe(400);
    expect(deliveryFeeCents(20)).toBe(700);
  });
  it('sobe para os 10 centavos seguintes', () => {
    expect(deliveryFeeCents(1)).toBe(420); // 415
    expect(deliveryFeeCents(3)).toBe(450); // 445
  });
});

describe('tempo', () => {
  it('é o preparo mais 3 minutos por km, para o minuto de cima', () => {
    expect(etaMinutes(20, 0)).toBe(20);
    expect(etaMinutes(20, 20)).toBe(26);
    expect(etaMinutes(20, 1)).toBe(21); // 20,3
  });
});
