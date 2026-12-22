import { z } from 'zod';
import { request } from '@/shared/api/http';
import { pageOf } from '@/shared/api/page';

export const paymentSchema = z.object({
  id: z.string(),
  booking_id: z.string(),
  amount_minor: z.number().int(),
  currency: z.string(),
  method: z.string().nullish(),
  status: z.enum([
    'payable',
    'pending',
    'succeeded',
    'failed',
    'cancelled',
    'expired',
  ]),
  attempt: z.number().int(),
  failure_reason: z.string().nullish(),
  redirect_url: z.string().nullish(),
});

export type Payment = z.infer<typeof paymentSchema>;

export type PaymentMethod = 'vnpay' | 'card';

export const paymentKeys = {
  forBooking: (bookingId: string) =>
    ['payments', 'booking', bookingId] as const,
  detail: (paymentId: string) => ['payments', 'detail', paymentId] as const,
};

export function listPayments(bookingId: string, signal?: AbortSignal) {
  return request('/payments', {
    query: { booking_id: bookingId, limit: 100 },
    schema: pageOf(paymentSchema),
    signal,
  });
}

export function getPayment(paymentId: string, signal?: AbortSignal) {
  return request(`/payments/${encodeURIComponent(paymentId)}`, {
    schema: paymentSchema,
    signal,
  });
}

export function startPayment(bookingId: string, method: PaymentMethod) {
  return request('/payments', {
    method: 'POST',
    body: { booking_id: bookingId, method },
    schema: paymentSchema,
  });
}

export function latestAttempt(payments: Payment[] | undefined) {
  return payments?.reduce<Payment | undefined>(
    (latest, next) =>
      !latest || next.attempt > latest.attempt ? next : latest,
    undefined,
  );
}
