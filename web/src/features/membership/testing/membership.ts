import { http, HttpResponse } from 'msw/http';
import type { Membership } from '../api/membership';
import type { StarTransaction } from '../api/useStarTransactions';

export function testMembership(
  overrides: Partial<Membership> = {},
): Membership {
  return {
    tier: 'bronze',
    balance: 0,
    qualifying_stars: 0,
    next_tier: { tier: 'silver', stars_needed: 10 },
    max_discount_percent: 5,
    redeem_step: { stars: 10, percent: 5 },
    ...overrides,
  };
}

export function testStarTransaction(
  overrides: Partial<StarTransaction> = {},
): StarTransaction {
  return {
    id: 'star-1',
    kind: 'earned',
    stars: 1,
    booking_id: 'booking-1',
    event_id: 'event-1',
    created_at: '2026-12-01T10:00:00Z',
    ...overrides,
  };
}

export function emptyMembershipHandlers() {
  return [
    http.get('*/api/v1/membership', () => HttpResponse.json(testMembership())),
    http.get('*/api/v1/membership/transactions', () =>
      HttpResponse.json({
        data: [],
        pagination: { limit: 20, offset: 0, total: 0, has_more: false },
      }),
    ),
  ];
}
