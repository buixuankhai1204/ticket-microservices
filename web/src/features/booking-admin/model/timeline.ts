import { formatEventTime } from '@/shared/lib/dates';
import type { AdminBooking } from './booking';

export interface TimelineEntry {
  label: string;
  at?: string;
  details: string[];
}

const cancellationReasons: Record<string, string> = {
  user_cancelled: 'The customer cancelled it.',
  admin_cancelled: 'An admin cancelled it.',
  event_cancelled: 'The event was cancelled.',
  sales_paused: 'Ticket sales for the event were paused.',
  hold_expired: 'The seat hold ran out.',
  seat_unavailable: 'A seat was already taken.',
  seat_not_found: 'A seat does not exist for the event.',
  event_not_found: 'The event does not exist.',
  event_ended: 'The event had already ended.',
  reservation_timeout: 'The seats could not be reserved in time.',
  confirm_failed: 'The booking could not be confirmed.',
};

function cancellation(booking: AdminBooking): TimelineEntry {
  const { failure_reason: reason, cancelled_by: by, cancel_note } = booking;
  const details = [];
  if (by) {
    details.push(`By admin ${by}`);
  }
  if (reason) {
    details.push(cancellationReasons[reason] ?? `Reason: ${reason}`);
  }
  if (cancel_note) {
    details.push(`Note: ${cancel_note}`);
  }
  return { label: 'Cancelled', details };
}

export function bookingTimeline(booking: AdminBooking): TimelineEntry[] {
  const entries: TimelineEntry[] = [
    { label: 'Created', at: booking.created_at, details: [] },
  ];
  switch (booking.status) {
    case 'pending':
      entries.push({ label: 'Waiting for the seats', details: [] });
      break;
    case 'held':
      entries.push({
        label: 'Held',
        details: booking.hold_expires_at
          ? [`Hold ends ${formatEventTime(booking.hold_expires_at)}`]
          : [],
      });
      break;
    case 'confirmed':
      entries.push(
        { label: 'Held', details: [] },
        { label: 'Confirmed', details: [] },
      );
      break;
    case 'cancelled':
      entries.push(cancellation(booking));
      break;
  }
  if (booking.checked_in_at) {
    entries.push({
      label: 'Checked in',
      at: booking.checked_in_at,
      details: booking.checked_in_by
        ? [`By admin ${booking.checked_in_by}`]
        : [],
    });
  }
  return entries;
}
