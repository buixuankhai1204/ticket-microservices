import { describe, expect, it } from 'vitest';
import { testMembership } from '../testing/membership';
import { redeemChoices } from './redeem';

describe('redeemChoices', () => {
  it.each([
    ['the balance is the limit', 25, 15, [10, 20]],
    ['the tier is the limit', 100, 10, [10, 20]],
    ['the balance is below one step', 9, 20, []],
    ['the balance is negative', -30, 20, []],
  ])('offers whole steps when %s', (_, balance, maxPercent, stars) => {
    const choices = redeemChoices(
      testMembership({
        balance,
        max_discount_percent: maxPercent,
        redeem_step: { stars: 10, percent: 5 },
      }),
    );

    expect(choices.map((choice) => choice.stars)).toEqual(stars);
    expect(choices.map((choice) => choice.percent)).toEqual(
      stars.map((count) => count / 2),
    );
  });
});
