import { z } from 'zod';
import { pageOf } from '@/shared/api/page';

export const eventStatusSchema = z.enum([
  'draft',
  'on_sale',
  'paused',
  'cancelled',
]);

const eventSchema = z.object({
  id: z.string(),
  name: z.string(),
  description: z.string(),
  venue: z.string(),
  starts_at: z.string(),
  ends_at: z.string(),
  created_at: z.string(),
  status: eventStatusSchema,
  cancel_reason: z.string().nullable(),
});

export const seatCountsSchema = z.object({
  capacity: z.number().int().nonnegative(),
  available: z.number().int().nonnegative(),
  reserved: z.number().int().nonnegative(),
  booked: z.number().int().nonnegative(),
});

const adminEventItemSchema = z
  .object({
    event: eventSchema,
    seats: seatCountsSchema,
  })
  .transform(({ event, seats }) => ({ ...event, seats }));

export const adminEventPageSchema = pageOf(adminEventItemSchema);

export const adminEventDetailSchema = z
  .object({ event: eventSchema })
  .transform(({ event }) => event);

export type AdminEvent = z.infer<typeof adminEventItemSchema>;
export type AdminEventDetail = z.infer<typeof adminEventDetailSchema>;
