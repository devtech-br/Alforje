import { describe, expect, it } from 'vitest';
import { hasOverlap, isOpenAt } from './opening-hours.ts';

const DOMINGO = 0;
const SEXTA = 5;
const SABADO = 6;
const turno = (weekday: number, opensAt: string, closesAt: string) => ({
  weekday,
  opensAt,
  closesAt,
});

/** Um instante escrito no horário de Brasília. 15/01/2027 é uma sexta-feira. */
const brasilia = (texto: string) => new Date(`${texto}-03:00`);

describe('isOpenAt', () => {
  const almoco = [turno(SEXTA, '11:00', '15:00')];

  it.each([
    ['um minuto antes de abrir', '2027-01-15T10:59:59', false],
    ['na hora em que abre', '2027-01-15T11:00:00', true],
    ['no último minuto', '2027-01-15T14:59:59', true],
    ['na hora em que fecha', '2027-01-15T15:00:00', false],
    ['no mesmo horário de outro dia', '2027-01-16T12:00:00', false],
  ])('%s', (_caso, agora, aberta) => {
    expect(isOpenAt(almoco, brasilia(agora))).toBe(aberta);
  });

  const madrugada = [turno(SEXTA, '18:00', '02:00')];

  it.each([
    ['antes da meia-noite', '2027-01-15T23:59:00', true],
    ['depois da meia-noite, já no sábado', '2027-01-16T01:59:00', true],
    ['quando fecha, no sábado', '2027-01-16T02:00:00', false],
    ['na madrugada anterior, que é do turno de quinta', '2027-01-15T01:00:00', false],
  ])('com um turno que passa da meia-noite: %s', (_caso, agora, aberta) => {
    expect(isOpenAt(madrugada, brasilia(agora))).toBe(aberta);
  });

  it('continua aberta do sábado para o domingo, na virada da semana', () => {
    const turnos = [turno(SABADO, '18:00', '02:00')];
    expect(isOpenAt(turnos, brasilia('2027-01-17T01:00:00'))).toBe(true);
  });

  it('entende 00:00 no fechamento como o fim do dia', () => {
    const turnos = [turno(SEXTA, '18:00', '00:00')];
    expect(isOpenAt(turnos, brasilia('2027-01-15T23:59:00'))).toBe(true);
    expect(isOpenAt(turnos, brasilia('2027-01-16T00:00:00'))).toBe(false);
  });

  it('fica aberta sem parar com dois turnos por dia, um emendado no outro', () => {
    const turnos = [0, 1, 2, 3, 4, 5, 6].flatMap((dia) => [
      turno(dia, '00:00', '12:00'),
      turno(dia, '12:00', '00:00'),
    ]);
    expect(hasOverlap(turnos)).toBe(false);
    for (const hora of ['00:00', '11:59', '12:00', '23:59']) {
      expect(isOpenAt(turnos, brasilia(`2027-01-16T${hora}:00`))).toBe(true);
    }
  });

  it('usa o horário de Brasília, e não o do servidor', () => {
    // Em UTC já é sábado, 01:00. Em Brasília ainda é sexta, 22:00.
    expect(isOpenAt([turno(SEXTA, '18:00', '23:00')], new Date('2027-01-16T01:00:00Z'))).toBe(true);
  });

  it('fica fechada quando não tem nenhum turno', () => {
    expect(isOpenAt([], brasilia('2027-01-15T12:00:00'))).toBe(false);
  });
});

describe('hasOverlap', () => {
  it.each([
    ['nenhum turno', [], false],
    ['um turno só', [turno(SEXTA, '18:00', '02:00')], false],
    ['almoço e jantar', [turno(SEXTA, '18:00', '23:00'), turno(SEXTA, '11:00', '15:00')], false],
    [
      'um turno que começa quando o outro termina',
      [turno(SEXTA, '11:00', '15:00'), turno(SEXTA, '15:00', '20:00')],
      false,
    ],
    [
      'o mesmo horário em dias diferentes',
      [turno(SEXTA, '11:00', '15:00'), turno(SABADO, '11:00', '15:00')],
      false,
    ],
    [
      'dois turnos no mesmo horário',
      [turno(SEXTA, '11:00', '15:00'), turno(SEXTA, '11:00', '12:00')],
      true,
    ],
    [
      'um turno que começa dentro do outro',
      [turno(SEXTA, '11:00', '15:00'), turno(SEXTA, '14:59', '20:00')],
      true,
    ],
    [
      'a madrugada que entra no turno do dia seguinte',
      [turno(SEXTA, '18:00', '02:00'), turno(SABADO, '01:00', '05:00')],
      true,
    ],
    [
      'a madrugada de sábado que entra no domingo',
      [turno(DOMINGO, '01:00', '05:00'), turno(SABADO, '18:00', '02:00')],
      true,
    ],
  ])('%s', (_caso, turnos, esperado) => {
    expect(hasOverlap(turnos)).toBe(esperado);
  });
});
