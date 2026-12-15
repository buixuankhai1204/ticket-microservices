import { z } from 'zod';

export const BOOKING_STATUSES = [
  'pending',
  'held',
  'confirmed',
  'cancelled',
] as const;

export type BookingStatus = (typeof BOOKING_STATUSES)[number];

export const BOOKING_STATUS_LABELS: Record<BookingStatus, string> = {
  pending: 'Pending',
  held: 'Held',
  confirmed: 'Confirmed',
  cancelled: 'Cancelled',
};

export const BOOKING_STATUS_TONES = {
  pending: 'warning',
  held: 'warning',
  confirmed: 'success',
  cancelled: 'neutral',
} as const satisfies Record<BookingStatus, string>;

export function readBookingStatus(
  value: string | null,
): BookingStatus | undefined {
  return BOOKING_STATUSES.find((status) => status === value);
}

export const adminBookingSchema = z.object({
  id: z.string(),
  user_id: z.string(),
  event_id: z.string(),
  seat_ids: z.array(z.string()),
  status: z.enum(BOOKING_STATUSES),
  failure_reason: z.string().nullable(),
  hold_expires_at: z.string().nullable(),
  subtotal_minor: z.number().int().nullable(),
  total_minor: z.number().int().nullable(),
  discount: z
    .object({
      status: z.enum(['pending', 'applied', 'rejected']),
      stars: z.number().int(),
      percent: z.number().int().nullable(),
      discount_minor: z.number().int().nullable(),
      reason: z.string().nullable(),
    })
    .nullable(),
  created_at: z.string(),
  updated_at: z.string(),
  cancelled_by: z.string().nullable(),
  cancel_note: z.string().nullable(),
  checked_in_at: z.string().nullable(),
  checked_in_by: z.string().nullable(),
});

export type AdminBooking = z.infer<typeof adminBookingSchema>;
