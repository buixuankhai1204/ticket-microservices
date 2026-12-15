import type { TicketEvent } from '../api/events';
import { hasEnded } from './ended';

export function whyNotBookable(event: TicketEvent): string | null {
  if (event.status === 'cancelled') {
    return 'This event has been cancelled, so it cannot be booked.';
  }
  if (hasEnded(event)) {
    return 'This event has ended, so it can no longer be booked.';
  }
  if (event.status === 'paused') {
    return 'Ticket sales are paused, so this event cannot be booked right now.';
  }
  return null;
}
