import { ApiError } from '@/shared/api/errors';
import type { Booking } from '../api/bookings';

const CLOCK_SKEW_MS = 5_000;
const GATEWAY_TIMEOUTS = [502, 503, 504];

export function isCreateOutcomeUnknown(error: unknown): boolean {
  if (!(error instanceof ApiError)) {
    return false;
  }
  if (error.kind !== 'http') {
    return true;
  }
  return error.status !== null && GATEWAY_TIMEOUTS.includes(error.status);
}

const sameSeats = (a: readonly string[], b: readonly string[]) =>
  a.length === b.length && a.every((id) => b.includes(id));

export function bookingCreatedSince(
  bookings: readonly Booking[],
  eventId: string,
  seatIds: readonly string[],
  startedAt: number,
): Booking | undefined {
  return bookings.find(
    (booking) =>
      booking.event_id === eventId &&
      sameSeats(booking.seat_ids, seatIds) &&
      (booking.status === 'pending' || booking.status === 'held') &&
      Date.parse(booking.created_at) >= startedAt - CLOCK_SKEW_MS,
  );
}
