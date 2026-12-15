import { z } from 'zod';
import { ApiError, describeError } from '@/shared/api/errors';
import { formatDateTime } from '@/shared/lib/dates';
import type { AdminBooking } from './booking';

export interface CheckInVerdict {
  outcome: 'accepted' | 'refused' | 'failed';
  title: string;
  reason: string;
}

const refusalSchema = z.discriminatedUnion('code', [
  z.object({
    code: z.literal('already_checked_in'),
    checked_in_at: z.string(),
  }),
  z.object({ code: z.literal('wrong_event') }),
  z.object({ code: z.literal('not_confirmed') }),
]);

export function refusalReason(error: unknown): string | undefined {
  if (!(error instanceof ApiError)) {
    return undefined;
  }
  if (error.status === 404) {
    return 'No booking has this id.';
  }
  if (error.status === 400) {
    return 'This is not a booking id.';
  }
  const refusal = refusalSchema.safeParse(error.body).data;
  if (error.status !== 409 || !refusal) {
    return undefined;
  }
  switch (refusal.code) {
    case 'already_checked_in':
      return `Already checked in at ${formatDateTime(refusal.checked_in_at)}.`;
    case 'wrong_event':
      return 'This booking is for another event.';
    case 'not_confirmed':
      return 'This booking is not confirmed.';
  }
}

export function acceptedVerdict(booking: AdminBooking): CheckInVerdict {
  const seats = booking.seat_ids.length;
  return {
    outcome: 'accepted',
    title: 'Accepted',
    reason: `${seats} ${seats === 1 ? 'seat' : 'seats'}.`,
  };
}

export function rejectedVerdict(error: unknown): CheckInVerdict {
  const reason = refusalReason(error);
  return reason
    ? { outcome: 'refused', title: 'Refused', reason }
    : {
        outcome: 'failed',
        title: 'Check failed',
        reason: `${describeError(error)} Scan the booking again.`,
      };
}
