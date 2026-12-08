import { describe, expect, it } from 'vitest';
import { BookingRef, type BookingRefStatus } from './booking-ref.js';
import {
  BookingCancelledError,
  BookingHoldExpiredError,
  BookingNotConfirmedError,
  NotFoundError,
} from './errors.js';

const EXPIRY = new Date('2026-12-08T10:10:00.000Z');
const before = new Date(EXPIRY.getTime() - 1);
const after = new Date(EXPIRY.getTime() + 1);

function ref(status: BookingRefStatus, holdExpiresAt: Date | null) {
  return BookingRef.restore({
    bookingId: 'booking',
    userId: 'owner',
    ticketedEventId: 'event',
    status,
    holdExpiresAt,
    updatedAt: before,
  });
}

describe('BookingRef.assertOrderableBy', () => {
  it('lets the owner order a hold before its expiry and a confirmed booking at any time', () => {
    for (const [booking, now] of [
      [ref('held', EXPIRY), before],
      [ref('confirmed', EXPIRY), after],
      [ref('confirmed', null), after],
    ] as const) {
      expect(() => booking.assertOrderableBy('owner', now)).not.toThrow();
    }
  });

  it.each([
    ['a hold at its expiry', 'held', EXPIRY, EXPIRY, BookingHoldExpiredError],
    ['a hold past its expiry', 'held', EXPIRY, after, BookingHoldExpiredError],
    ['a hold with no expiry', 'held', null, before, BookingNotConfirmedError],
    ['a cancelled booking', 'cancelled', EXPIRY, before, BookingCancelledError],
  ] as const)('refuses %s', (_, status, holdExpiresAt, now, error) => {
    expect(() =>
      ref(status, holdExpiresAt).assertOrderableBy('owner', now),
    ).toThrow(error);
  });

  it('tells a stranger nothing about the booking, whatever its state', () => {
    for (const status of ['held', 'confirmed', 'cancelled'] as const) {
      expect(() =>
        ref(status, EXPIRY).assertOrderableBy('stranger', after),
      ).toThrow(NotFoundError);
    }
  });
});
