// Os horários de funcionamento. Um turno pode passar da meia-noite: "sexta, 18:00 às 02:00"
// termina no sábado.
//
// Para não tratar a meia-noite como um caso especial, a semana vira uma régua de minutos:
// domingo, 00:00, é o 0, e sábado, 23:59, é o 10.079. Depois do fim, ela volta para o começo.

export type Shift = { weekday: number; opensAt: string; closesAt: string };

const MINUTES_IN_DAY = 24 * 60;
const MINUTES_IN_WEEK = 7 * MINUTES_IN_DAY;
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

const brasiliaClock = new Intl.DateTimeFormat('en-US', {
  timeZone: 'America/Sao_Paulo',
  weekday: 'short',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23', // de 00 a 23. Sem isto, a meia-noite pode sair como 24.
});

/** A loja abre no minuto em que o turno começa e fecha no minuto em que ele termina. */
export function isOpenAt(shifts: readonly Shift[], now: Date): boolean {
  const minute = minuteOfWeek(now);
  return shifts.some((shift) => {
    const { start, duration } = toRuler(shift);
    // Quantos minutos se passaram desde a última vez que este turno começou.
    const elapsed = (minute - start + MINUTES_IN_WEEK) % MINUTES_IN_WEEK;
    return elapsed < duration;
  });
}

/** Diz se algum turno começa antes de o anterior terminar. */
export function hasOverlap(shifts: readonly Shift[]): boolean {
  const ordered = shifts.map(toRuler).sort((a, b) => a.start - b.start);
  return ordered.some(({ start, duration }, i) => {
    const next = ordered[i + 1];
    // Depois do último turno da semana vem o primeiro, já na semana seguinte.
    const nextStart = next ? next.start : ordered[0]!.start + MINUTES_IN_WEEK;
    return nextStart - start < duration;
  });
}

function toRuler({ weekday, opensAt, closesAt }: Shift): { start: number; duration: number } {
  const opens = minuteOfDay(opensAt);
  // Se fecha "antes" de abrir, a conta dá negativo: somar um dia leva para depois da meia-noite.
  const duration = (minuteOfDay(closesAt) - opens + MINUTES_IN_DAY) % MINUTES_IN_DAY;
  return { start: weekday * MINUTES_IN_DAY + opens, duration };
}

/** "18:30" vira 1110. */
function minuteOfDay(time: string): number {
  return Number(time.slice(0, 2)) * 60 + Number(time.slice(3));
}

function minuteOfWeek(now: Date): number {
  const parts = brasiliaClock.formatToParts(now);
  const read = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((part) => part.type === type)?.value ?? '';
  const weekday = WEEKDAYS.indexOf(read('weekday'));
  return weekday * MINUTES_IN_DAY + Number(read('hour')) * 60 + Number(read('minute'));
}
