import type { AdminEvent } from './event';

const DAY_MS = 24 * 60 * 60 * 1000;
const SOON_MS = 7 * DAY_MS;

export const DASHBOARD_EVENTS = 100;
export const TOP_EVENTS = 5;

export function sellThrough({
  booked,
  capacity,
}: Pick<AdminEvent['seats'], 'booked' | 'capacity'>): number {
  return capacity > 0 ? Math.floor((booked * 100) / capacity) : 0;
}

export function dashboardFigures(events: AdminEvent[]) {
  const sellable = events.filter((event) => event.status !== 'cancelled');
  const capacity = sellable.reduce((sum, { seats }) => sum + seats.capacity, 0);
  const booked = sellable.reduce((sum, { seats }) => sum + seats.booked, 0);
  return {
    onSale: events.filter((event) => event.status === 'on_sale').length,
    seatsSold: booked,
    sellThrough: sellThrough({ capacity, booked }),
  };
}

export function topEvents(events: AdminEvent[]): AdminEvent[] {
  return events
    .filter((event) => event.status !== 'cancelled' && event.seats.booked > 0)
    .sort((a, b) => b.seats.booked - a.seats.booked)
    .slice(0, TOP_EVENTS);
}

export function drafts(events: AdminEvent[]): AttentionItem[] {
  return events
    .filter((event) => event.status === 'draft')
    .sort((a, b) => Date.parse(a.starts_at) - Date.parse(b.starts_at))
    .map((event) => ({ event, reason: 'Not published' }));
}

export interface AttentionItem {
  event: AdminEvent;
  reason: string;
}

export function needsAttention(
  events: AdminEvent[],
  now = Date.now(),
): AttentionItem[] {
  const paused = events
    .filter((event) => event.status === 'paused')
    .sort((a, b) => Date.parse(a.starts_at) - Date.parse(b.starts_at))
    .map((event) => ({ event, reason: 'Sales are paused' }));
  const unsold = events
    .filter((event) => {
      const starts = Date.parse(event.starts_at);
      return (
        event.status === 'on_sale' &&
        event.seats.booked === 0 &&
        starts >= now &&
        starts <= now + SOON_MS
      );
    })
    .sort((a, b) => Date.parse(a.starts_at) - Date.parse(b.starts_at))
    .map((event) => ({ event, reason: 'Starts within 7 days, no sales' }));
  return [...paused, ...unsold];
}
