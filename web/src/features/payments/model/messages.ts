import { ApiError, describeError, hasStatus } from '@/shared/api/errors';
import type { Payment } from '../api/payments';

export function describeAttempt(payment: Payment): string | null {
  switch (payment.status) {
    case 'failed':
      return 'The payment did not go through. You have not been charged.';
    case 'expired':
      return 'The payment page expired before the payment was completed.';
    case 'cancelled':
      return payment.failure_reason === 'booking_cancelled'
        ? 'The booking was cancelled, so this payment was cancelled.'
        : 'This payment was cancelled because you started another one.';
    case 'pending':
      return 'Your last payment was not completed.';
    default:
      return null;
  }
}

export function describeStartError(error: unknown): string {
  if (hasStatus(error, 409)) {
    return 'This booking can no longer be paid. Its hold may have run out or it was cancelled.';
  }
  if (error instanceof ApiError && error.status === 502) {
    return 'The payment provider is not answering. Try again in a moment.';
  }
  return describeError(error);
}
