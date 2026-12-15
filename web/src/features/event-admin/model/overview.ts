import type { AdminEvent } from './event';

const SOON_MS = 7 * 24 * 60 * 60 * 1000;

export function startingSoon(
  events: AdminEvent[],
  now = Date.now(),
): AdminEvent[] {
  return events
    .filter(
      (event) =>
        event.status !== 'cancelled' &&
        Date.parse(event.ends_at) > now &&
        Date.parse(event.starts_at) <= now + SOON_MS,
    )
    .sort((a, b) => Date.parse(a.starts_at) - Date.parse(b.starts_at));
}

export function sellThrough({ booked, capacity }: AdminEvent['seats']): number {
  return capacity > 0 ? Math.floor((booked * 100) / capacity) : 0;
}
