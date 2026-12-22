import { expect, it } from 'vitest';
import { brasiliaDay } from './brasilia-day.ts';

it('vira o dia à meia-noite de Brasília, e não à do UTC', () => {
  const dia15 = {
    date: '2027-01-15',
    start: new Date('2027-01-15T03:00:00Z'),
    end: new Date('2027-01-16T03:00:00Z'),
  };
  expect(brasiliaDay(new Date('2027-01-15T03:00:00Z'))).toEqual(dia15);
  expect(brasiliaDay(new Date('2027-01-16T02:59:59Z'))).toEqual(dia15);
  expect(brasiliaDay(new Date('2027-01-16T03:00:00Z')).date).toBe('2027-01-16');
});
