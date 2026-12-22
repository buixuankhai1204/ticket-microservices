import type { Payment } from '../api/payments';

export function testPayment(overrides: Partial<Payment> = {}): Payment {
  return {
    id: 'payment-1',
    booking_id: 'booking-1',
    amount_minor: 10_000,
    currency: 'VND',
    method: null,
    status: 'payable',
    attempt: 1,
    failure_reason: null,
    redirect_url: null,
    ...overrides,
  };
}

export function paymentPage(...payments: Payment[]) {
  return {
    data: payments,
    pagination: {
      limit: 100,
      offset: 0,
      total: payments.length,
      has_more: false,
    },
  };
}
