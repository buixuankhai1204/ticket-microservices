import type { TicketEvent } from '../api/events';
import { hasEnded } from './ended';

function fold(text: string): string {
  return text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
}

export function matchesQuery(event: TicketEvent, query: string): boolean {
  const text = fold(`${event.name}\n${event.venue}\n${event.description}`);
  return fold(query)
    .split(/\s+/)
    .every((term) => text.includes(term));
}

export function soonestFirst(
  events: TicketEvent[],
  now = Date.now(),
): TicketEvent[] {
  return events.toSorted((a, b) => {
    const aEnded = hasEnded(a, now);
    if (aEnded !== hasEnded(b, now)) {
      return aEnded ? 1 : -1;
    }
    const byStart = Date.parse(a.starts_at) - Date.parse(b.starts_at);
    return aEnded ? -byStart : byStart;
  });
}
