import { describeError, hasStatus } from '@/shared/api/errors';

const failureReasons: Record<string, string> = {
  seat_unavailable: 'Someone else took one of the seats first.',
  seat_not_found: 'One of the seats does not exist for this event.',
  event_not_found: 'The event no longer exists.',
  event_ended: 'The event has already ended.',
  reservation_timeout: 'The seats could not be reserved in time.',
  confirm_failed: 'The booking could not be confirmed.',
  hold_expired: 'Your seat hold ran out before the booking was confirmed.',
  user_cancelled: 'You cancelled this booking.',
};

export function describeFailure(reason: string | null | undefined): string {
  if (!reason) {
    return 'The booking was cancelled.';
  }
  return failureReasons[reason] ?? `The booking was cancelled (${reason}).`;
}

export function describeBookingError(error: unknown): string {
  if (hasStatus(error, 409)) {
    return 'You can hold at most 10 seats for one event, counting your earlier bookings.';
  }
  return describeError(error);
}

export function describeConfirmError(error: unknown): string {
  return hasStatus(error, 409)
    ? 'This booking can no longer be confirmed.'
    : 'We could not tell whether the booking was confirmed. It is safe to try again.';
}
