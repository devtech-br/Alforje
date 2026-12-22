import { createHash } from 'node:crypto';
import type { Point } from './delivery-estimate.ts';

/** Deixa iguais os textos que uma pessoa leria como iguais: "Rua  São João" e "rua sao joao". */
function normalize(text: string): string {
  return text
    .normalize('NFD') // separa a letra do acento: "ã" vira "a" + "~"
    .replace(/\p{Diacritic}/gu, '') // apaga os acentos
    .toLowerCase()
    .trim()
    .replace(/\s+/g, ' ');
}

/** Transforma um byte (0 a 255) num deslocamento de -0,5 a 0,5 km, com precisão de metros. */
function byteToOffsetKm(byte: number): number {
  return byte / 255 - 0.5;
}

/**
 * Inventa a posição de um endereço: o centro do bairro mais um deslocamento de até 0,5 km.
 * O deslocamento vem de um hash da rua e do número. O hash embaralha o texto, mas o mesmo
 * texto dá sempre o mesmo resultado, então o endereço nunca muda de lugar no mapa.
 */
export function addressPosition(districtCenter: Point, street: string, number: string): Point {
  const text = `${normalize(street)}|${normalize(number)}`;
  const hash = createHash('sha256').update(text).digest();
  const inMeters = (km: number) => Math.round(km * 1000) / 1000;
  return {
    x: inMeters(districtCenter.x + byteToOffsetKm(hash.readUInt8(0))),
    y: inMeters(districtCenter.y + byteToOffsetKm(hash.readUInt8(1))),
  };
}
