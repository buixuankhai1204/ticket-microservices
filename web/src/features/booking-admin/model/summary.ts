import { z } from 'zod';

const count = z.number().int().nonnegative();

export const bookingSummarySchema = z.object({
  by_status: z.object({
    pending: count,
    held: count,
    confirmed: count,
    cancelled: count,
  }),
  confirmed_seats: count,
  ticket_value_minor: count,
  discount_minor: count,
  net_minor: z.number().int(),
  checked_in_bookings: count,
  checked_in_seats: count,
  open_bookings: count,
});
