import type { Tier } from '../api/membership';
import type { StarTransaction } from '../api/useStarTransactions';

export const tierNames: Record<Tier, string> = {
  bronze: 'Bronze',
  silver: 'Silver',
  gold: 'Gold',
  platinum: 'Platinum',
};

export const kindNames: Record<StarTransaction['kind'], string> = {
  earned: 'Earned from a confirmed booking',
  revoked: 'Taken back after a cancellation',
  redeemed: 'Spent on a discount',
  refunded: 'Returned after a discount was removed',
};

export function signedStars(stars: number): string {
  return stars > 0 ? `+${stars}` : String(stars);
}
