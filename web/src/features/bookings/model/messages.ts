import { ApiError, describeError, hasStatus } from '@/shared/api/errors';

const failureReasons: Record<string, string> = {
  seat_unavailable: 'Someone else took one of the seats first.',
  seat_not_found: 'One of the seats does not exist for this event.',
  event_not_found: 'The event no longer exists.',
  event_ended: 'The event has already ended.',
  reservation_timeout: 'The seats could not be reserved in time.',
  confirm_failed: 'The booking could not be confirmed.',
  hold_expired: 'Your seat hold ran out before the booking was confirmed.',
  user_cancelled: 'You cancelled this booking.',
  event_cancelled: 'The event was cancelled, so this booking was too.',
  sales_paused: 'Ticket sales for this event are paused.',
  admin_cancelled: 'The organiser cancelled this booking.',
};

export function describeFailure(reason: string | null | undefined): string {
  if (!reason) {
    return 'The booking was cancelled.';
  }
  return failureReasons[reason] ?? `The booking was cancelled (${reason}).`;
}

function isCancelledEvent(error: unknown): boolean {
  return error instanceof ApiError && error.message === 'event cancelled';
}

export function describeBookingError(error: unknown): string {
  if (hasStatus(error, 409)) {
    if (isCancelledEvent(error)) {
      return 'This event has been cancelled, so it can no longer be booked.';
    }
    return 'You can hold at most 10 seats for one event, counting your earlier bookings.';
  }
  return describeError(error);
}

export function describeConfirmError(error: unknown): string {
  if (error instanceof ApiError && error.message === 'discount pending') {
    return 'Your stars are still being applied. Confirm once they are applied, or remove them.';
  }
  if (hasStatus(error, 409) && isCancelledEvent(error)) {
    return 'This event has been cancelled, so this booking cannot be confirmed.';
  }
  return hasStatus(error, 409)
    ? 'This booking can no longer be confirmed.'
    : 'We could not tell whether the booking was confirmed. It is safe to try again.';
}

export function describeCheckoutError(error: unknown): string {
  if (error instanceof ApiError && error.message === 'discount pending') {
    return 'Your stars are still being applied. Pay once they are applied, or remove them.';
  }
  if (hasStatus(error, 409) && isCancelledEvent(error)) {
    return 'This event has been cancelled, so this booking cannot be paid.';
  }
  return hasStatus(error, 409)
    ? 'This booking can no longer be paid. Its hold may have run out.'
    : describeError(error);
}

const rejectionReasons: Record<string, string> = {
  invalid_amount: 'That number of stars cannot be spent on a discount.',
  tier_limit: 'That is more stars than your tier can spend on one booking.',
  insufficient_stars: 'You do not have enough stars for that discount.',
  booking_closed: 'This booking is no longer open for a discount.',
  already_redeemed: 'Stars were already spent on this booking.',
};

export function describeDiscountRejection(
  reason: string | null | undefined,
): string {
  const text = reason ? rejectionReasons[reason] : undefined;
  return `Your stars were not applied. ${text ?? 'The discount was refused.'}`;
}

const discountConflicts: Record<string, string> = {
  'booking is not held':
    'This booking is no longer held, so stars cannot be changed.',
  'the seat hold has expired': 'Your seat hold has expired.',
  'booking has no price': 'This booking has no price to take a discount from.',
  'discount pending': 'Your stars are still being applied. Wait a moment.',
  'discount already applied':
    'Stars are already applied to this booking. Remove them to choose another amount.',
};

export function describeDiscountError(error: unknown): string {
  if (hasStatus(error, 400)) {
    return 'Choose a number of stars between 1 and 1000.';
  }
  if (hasStatus(error, 409) && error instanceof ApiError) {
    return (
      discountConflicts[error.message] ??
      'The discount could not be changed on this booking.'
    );
  }
  return describeError(error);
}
