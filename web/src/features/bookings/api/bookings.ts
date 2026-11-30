import { z } from 'zod';
import { request } from '@/shared/api/http';

export const bookingSchema = z.object({
  id: z.string(),
  event_id: z.string(),
  seat_ids: z.array(z.string()),
  status: z.enum(['pending', 'confirmed', 'cancelled']),
  failure_reason: z.string().nullish(),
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

export function getBooking(bookingId: string, signal?: AbortSignal) {
  return request(`/bookings/${encodeURIComponent(bookingId)}`, {
    schema: bookingSchema,
    signal,
  });
}

export function cancelBooking(bookingId: string) {
  return request(`/bookings/${encodeURIComponent(bookingId)}/cancel`, {
    method: 'POST',
    schema: bookingSchema,
  });
}
