import { z } from 'zod';
import { seatCountsSchema } from './event';

const seatTotalsSchema = seatCountsSchema.extend({
  booked_value_minor: z.number().int().nonnegative(),
});

export const eventSummarySchema = z.object({
  sections: z.array(seatTotalsSchema.extend({ name: z.string() })),
  totals: seatTotalsSchema,
});

export type SeatTotals = z.infer<typeof seatTotalsSchema>;
export type EventSummary = z.infer<typeof eventSummarySchema>;
