import { describe, expect, it } from 'vitest';
import { testSeat } from '../testing/seat';
import { priceTiers, sectionsOf } from './availability';

describe('venue summary', () => {
  it('prices a section by its free seats and counts only those', () => {
    expect(
      sectionsOf([
        testSeat('B10 1 1', { status: 'booked', price_minor: 100 }),
        testSeat('B10 1 2', { price_minor: 900 }),
        testSeat('B2 1 1', { status: 'reserved', price_minor: 400 }),
      ]),
    ).toEqual([
      {
        name: 'B2',
        total_seats: 1,
        available_seats: 0,
        min_price_minor: 400,
      },
      {
        name: 'B10',
        total_seats: 2,
        available_seats: 1,
        min_price_minor: 900,
      },
    ]);
  });

  it('puts every price in exactly one of at most four tiers', () => {
    expect(priceTiers([6, 1, 2, 3, 4, 5, 1])).toEqual([
      { fromMinor: 1, toMinor: 1 },
      { fromMinor: 2, toMinor: 3 },
      { fromMinor: 4, toMinor: 4 },
      { fromMinor: 5, toMinor: 6 },
    ]);
    expect(priceTiers([8, 8])).toEqual([{ fromMinor: 8, toMinor: 8 }]);
  });
});
