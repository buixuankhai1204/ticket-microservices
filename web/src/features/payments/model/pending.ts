const KEY = 'pending-payment';

export interface PendingPayment {
  bookingId: string;
  paymentId: string;
}

export function rememberPayment(pending: PendingPayment): void {
  try {
    sessionStorage.setItem(KEY, JSON.stringify(pending));
  } catch {
    return;
  }
}

export function recallPayment(): PendingPayment | null {
  try {
    const raw = sessionStorage.getItem(KEY);
    const value: unknown = raw ? JSON.parse(raw) : null;
    if (
      value &&
      typeof value === 'object' &&
      'bookingId' in value &&
      'paymentId' in value &&
      typeof value.bookingId === 'string' &&
      typeof value.paymentId === 'string'
    ) {
      return { bookingId: value.bookingId, paymentId: value.paymentId };
    }
  } catch {
    return null;
  }
  return null;
}

export function forgetPayment(): void {
  try {
    sessionStorage.removeItem(KEY);
  } catch {
    return;
  }
}
