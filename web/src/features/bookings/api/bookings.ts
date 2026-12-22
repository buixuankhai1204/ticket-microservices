import { z } from 'zod';
import { request } from '@/shared/api/http';
import { pageOf } from '@/shared/api/page';

export const discountSchema = z.object({
  status: z.enum(['pending', 'applied', 'rejected']),
  stars: z.number().int(),
  percent: z.number().int().nullish(),
  discount_minor: z.number().int().nullish(),
  reason: z.string().nullish(),
});

export type Discount = z.infer<typeof discountSchema>;

export const bookingSchema = z.object({
  id: z.string(),
  event_id: z.string(),
  seat_ids: z.array(z.string()),
  status: z.enum(['pending', 'held', 'confirmed', 'cancelled']),
  failure_reason: z.string().nullish(),
  hold_expires_at: z.string().nullish(),
  hold_seconds_remaining: z.number().nullish(),
  subtotal_minor: z.number().int().nullish(),
  total_minor: z.number().int().nullish(),
  payment_required: z.boolean().optional(),
  discount: discountSchema.nullish(),
  created_at: z.string(),
});

export type Booking = z.infer<typeof bookingSchema>;

export const bookingKeys = {
  lists: ['bookings', 'list'] as const,
  detail: (bookingId: string) => ['bookings', 'detail', bookingId] as const,
};

export interface NewBooking {
  eventId: string;
  seatIds: string[];
}

export function createBooking({ eventId, seatIds }: NewBooking) {
  return request('/bookings', {
    method: 'POST',
    body: { event_id: eventId, seat_ids: seatIds },
    schema: bookingSchema,
  });
}

export function listBookings(offset: number, signal?: AbortSignal) {
  return request('/bookings', {
    query: { limit: 20, offset },
    schema: pageOf(bookingSchema),
    signal,
  });
}

export function getBooking(bookingId: string, signal?: AbortSignal) {
  return request(`/bookings/${encodeURIComponent(bookingId)}`, {
    schema: bookingSchema,
    signal,
  });
}

export function confirmBooking(bookingId: string) {
  return request(`/bookings/${encodeURIComponent(bookingId)}/confirm`, {
    method: 'POST',
    schema: bookingSchema,
  });
}

export function cancelBooking(bookingId: string) {
  return request(`/bookings/${encodeURIComponent(bookingId)}/cancel`, {
    method: 'POST',
    schema: bookingSchema,
  });
}

export function requestDiscount(bookingId: string, stars: number) {
  return request(`/bookings/${encodeURIComponent(bookingId)}/discount`, {
    method: 'POST',
    body: { stars },
    schema: bookingSchema,
  });
}

export function removeDiscount(bookingId: string) {
  return request(`/bookings/${encodeURIComponent(bookingId)}/discount`, {
    method: 'DELETE',
    schema: bookingSchema,
  });
}

export function checkoutBooking(bookingId: string) {
  return request(`/bookings/${encodeURIComponent(bookingId)}/checkout`, {
    method: 'POST',
    schema: bookingSchema,
  });
}
