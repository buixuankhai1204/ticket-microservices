import { describe, expect, it } from 'vitest';
import { ApiError } from '@/shared/api/errors';
import {
  describeBookingError,
  describeConfirmError,
  describeDiscountError,
  describeDiscountRejection,
  describeFailure,
} from './messages';

const conflict = (message: string) =>
  new ApiError({ kind: 'http', status: 409, message });

describe('discount messages', () => {
  it('has its own sentence for each rejection reason and a fallback for others', () => {
    const reasons = [
      'invalid_amount',
      'tier_limit',
      'insufficient_stars',
      'booking_closed',
      'already_redeemed',
    ];
    const messages = new Set(reasons.map(describeDiscountRejection));
    const fallback = describeDiscountRejection('something_new');

    expect(messages.size).toBe(reasons.length);
    expect(messages.has(fallback)).toBe(false);
    expect(describeDiscountRejection(null)).toBe(fallback);
  });

  it.each([
    'booking is not held',
    'the seat hold has expired',
    'booking has no price',
    'discount pending',
    'discount already applied',
  ])('turns the %s conflict into its own sentence', (message) => {
    expect(describeDiscountError(conflict(message))).not.toContain(
      'could not be changed',
    );
  });

  it('tells the buyer why a confirm was refused while stars are pending', () => {
    expect(describeConfirmError(conflict('discount pending'))).toContain(
      'still being applied',
    );
  });
});

describe('cancelled and paused event messages', () => {
  it.each(['event_cancelled', 'sales_paused', 'admin_cancelled'])(
    'explains the %s reason in words',
    (reason) => {
      expect(describeFailure(reason)).not.toContain(reason);
    },
  );

  it('does not blame the seat limit when the event was cancelled', () => {
    expect(describeBookingError(conflict('event cancelled'))).toContain(
      'has been cancelled',
    );
    expect(describeConfirmError(conflict('event cancelled'))).toContain(
      'has been cancelled',
    );
    expect(describeBookingError(conflict('seat limit reached'))).toContain(
      'at most 10 seats',
    );
  });
});
