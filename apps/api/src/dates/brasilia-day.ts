const isoDate = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'America/Sao_Paulo',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

/** O dia de um instante, no horário de Brasília. O banco guarda em UTC, e lá o dia vira às 21:00 daqui. */
export function brasiliaDay(instant: Date) {
  const date = isoDate.format(instant); // "2027-01-15"
  const start = new Date(`${date}T00:00:00-03:00`); // o Brasil não tem mais horário de verão
  const end = new Date(start.getTime() + 24 * 60 * 60_000);
  return { date, start, end };
}
