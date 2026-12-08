import { ApiError, describeError } from '@/shared/api/errors';
import type { Shortfall } from './cart';

const SHOP_CATCHING_UP =
  'The shop has not caught up with your booking yet. Try again in a moment.';

const conflicts: Record<string, string> = {
  'insufficient stock':
    'There is not enough stock for part of your order. The menu has been updated.',
  'product not available':
    'An item is no longer sold for this event. The menu has been updated.',
  'booking not confirmed': SHOP_CATCHING_UP,
  'booking hold expired':
    'Your seat hold has expired, so food and drinks can no longer be added.',
  'order already exists for booking':
    'This booking already has a food and drinks order. Cancel it to order something else.',
  'booking cancelled':
    'This booking is cancelled, so it cannot take new orders.',
};

export function describeOrderError(
  error: unknown,
  bookingConfirmed: boolean,
): string {
  if (error instanceof ApiError && error.status === 409) {
    if (bookingConfirmed && error.message === 'booking hold expired') {
      return SHOP_CATCHING_UP;
    }
    return conflicts[error.message] ?? describeError(error);
  }
  return describeError(error);
}

export function describeShortfall({ name, left }: Shortfall): string {
  if (name === null) {
    return 'An item is no longer sold and was removed from your order.';
  }
  return left === 0
    ? `${name} is sold out and was removed from your order.`
    : `${name} was lowered to ${left}, which is all that is left.`;
}

const cancelReasons: Record<string, string> = {
  customer_cancelled: 'You cancelled this order.',
  booking_cancelled: 'Cancelled because the booking was cancelled.',
};

export function describeCancelReason(
  reason: string | null | undefined,
): string {
  return (reason && cancelReasons[reason]) || 'This order was cancelled.';
}
