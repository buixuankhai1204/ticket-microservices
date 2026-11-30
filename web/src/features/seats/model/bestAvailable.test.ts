import { describe, expect, it } from 'vitest';
import { testSeat } from '../testing/seat';
import { bestAvailable } from './bestAvailable';

const ids = (...args: Parameters<typeof bestAvailable>) =>
  bestAvailable(...args)?.map((seat) => seat.id) ?? null;

describe('best available seats', () => {
  it('takes the cheapest block, then the front row, then the middle', () => {
    const seats = [
      ...[1, 2, 3, 4, 5, 6].map((n) => testSeat(`A 1 ${n}`)),
      ...[1, 2, 3, 4, 5, 6].map((n) => testSeat(`A 2 ${n}`)),
      testSeat('B 1 1', { price_minor: 100 }),
    ];

    expect(ids(seats, { quantity: 2 })).toEqual(['A 1 3', 'A 1 4']);
    expect(ids(seats, { quantity: 1 })).toEqual(['B 1 1']);
  });

  it('never splits a group across a taken seat, a gap or a row', () => {
    const seats = [
      testSeat('A 1 1'),
      testSeat('A 1 2', { status: 'booked' }),
      testSeat('A 1 3'),
      testSeat('A 1 5'),
      testSeat('A 2 6'),
      testSeat('A 2 8', { price_minor: 9000 }),
      testSeat('A 2 9', { price_minor: 9000 }),
    ];

    expect(ids(seats, { quantity: 2 })).toEqual(['A 2 8', 'A 2 9']);
    expect(ids(seats, { quantity: 2, maxPriceMinor: 8999 })).toBeNull();
    expect(ids(seats, { quantity: 3 })).toBeNull();
  });
});
