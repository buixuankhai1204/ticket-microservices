import type { Membership } from '../api/membership';

export interface RedeemChoice {
  stars: number;
  percent: number;
}

export function redeemChoices(membership: Membership): RedeemChoice[] {
  const {
    balance,
    max_discount_percent: maxPercent,
    redeem_step: step,
  } = membership;
  if (step.stars < 1 || step.percent < 1) {
    return [];
  }
  const byTier = Math.floor(maxPercent / step.percent);
  const byBalance = Math.floor(Math.max(balance, 0) / step.stars);
  const count = Math.min(byTier, byBalance);
  return Array.from({ length: count }, (_, index) => ({
    stars: (index + 1) * step.stars,
    percent: (index + 1) * step.percent,
  }));
}
