import { describe, expect, it } from 'vitest';
import { happensBetween, happensWithin, isReversed, type When } from './when';

const at = (day: number, hour = 12) => new Date(2030, 5, day, hour).getTime();

const on = (day: number, hour = 12) => ({
  starts_at: new Date(at(day, hour)).toISOString(),
  ends_at: new Date(at(day, hour + 1)).toISOString(),
});

const days = (when: Exclude<When, 'range'>, now: number) =>
  [5, 6, 7, 8, 9, 10].filter((day) => happensWithin(on(day), when, now));

describe('date filter', () => {
  it('means the coming Saturday and Sunday, or what is left of this one', () => {
    expect(days('weekend', at(5))).toEqual([8, 9]);
    expect(days('weekend', at(8, 8))).toEqual([8, 9]);
    expect(days('weekend', at(9, 8))).toEqual([9]);
  });

  it('includes both ends of a chosen range, past or not', () => {
    const between = (from: string, to: string) =>
      [5, 6, 7, 8].filter((day) => happensBetween(on(day, 23), { from, to }));

    expect(between('2030-06-06', '2030-06-07')).toEqual([6, 7]);
    expect(between('2030-06-07', '')).toEqual([7, 8]);
    expect(between('', 'not a date')).toEqual([5, 6, 7, 8]);
    expect(isReversed({ from: '2030-06-07', to: '2030-06-07' })).toBe(false);
    expect(isReversed({ from: '2030-06-07', to: '2030-06-06' })).toBe(true);
  });

  it('drops what is over and keeps what is still running', () => {
    expect(happensWithin(on(5, 9), 'today', at(5, 12))).toBe(false);
    expect(happensWithin(on(5, 12), 'today', at(5, 12))).toBe(true);
    expect(happensWithin(on(6, 0), 'today', at(5, 12))).toBe(false);
  });
});
