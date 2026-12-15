import { ApiError } from '@/shared/api/errors';
import type { Booking } from '../api/bookings';

const CLOCK_SKEW_MS = 5_000;
const GATEWAY_TIMEOUTS = [502, 503, 504];

export function isCreateOutcomeUnknown(error: unknown): boolean {
  if (!(error instanceof ApiError)) {
    return false;
  }
  if (error.kind === 'network' || error.kind === 'timeout') {
    return true;
  }
  return (
    error.kind === 'http' &&
    error.status !== null &&
    GATEWAY_TIMEOUTS.includes(error.status)
  );
}

export function bookingCreatedSince(
  bookings: readonly Booking[],
  eventId: string,
  startedAt: number,
): Booking | undefined {
  return bookings.find(
    (booking) =>
      booking.event_id === eventId &&
      (booking.status === 'pending' || booking.status === 'held') &&
      Date.parse(booking.created_at) >= startedAt - CLOCK_SKEW_MS,
  );
}
