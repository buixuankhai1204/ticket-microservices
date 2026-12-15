import type { TicketEvent } from '../api/events';

export function hasEnded(
  event: Pick<TicketEvent, 'ends_at'>,
  now = Date.now(),
): boolean {
  return Date.parse(event.ends_at) <= now;
}

export function isBookable(
  event: Pick<TicketEvent, 'ends_at' | 'status'>,
): boolean {
  return event.status === 'on_sale' && !hasEnded(event);
}
