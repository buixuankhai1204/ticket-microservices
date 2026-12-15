import type { TicketEvent } from '../api/events';
import { hasEnded } from './ended';
import { soonestFirst } from './search';

export const HERO_SHOWN = 5;
export const WEEK_DAYS = 7;

export const POSTER_TABS = [
  { value: 'now', label: 'Now showing' },
  { value: 'week', label: 'This week' },
  { value: 'soon', label: 'Coming soon' },
] as const;

export type PosterTab = (typeof POSTER_TABS)[number]['value'];

export function readPosterTab(value: string | null): PosterTab | null {
  return POSTER_TABS.find((tab) => tab.value === value)?.value ?? null;
}

export function onSaleNow(events: TicketEvent[], now: number): TicketEvent[] {
  return soonestFirst(
    events.filter(
      (event) => event.status === 'on_sale' && !hasEnded(event, now),
    ),
    now,
  );
}

export function heroEvents(events: TicketEvent[], now: number): TicketEvent[] {
  return onSaleNow(events, now).slice(0, HERO_SHOWN);
}

function midnight(now: number, daysAhead: number): number {
  const today = new Date(now);
  return new Date(
    today.getFullYear(),
    today.getMonth(),
    today.getDate() + daysAhead,
  ).getTime();
}

export function posterTabOf(event: TicketEvent, now: number): PosterTab {
  const start = Date.parse(event.starts_at);
  if (start < midnight(now, 1)) {
    return 'now';
  }
  return start < midnight(now, WEEK_DAYS) ? 'week' : 'soon';
}

export function groupByPosterTab(
  events: TicketEvent[],
  now: number,
): Record<PosterTab, TicketEvent[]> {
  const groups: Record<PosterTab, TicketEvent[]> = {
    now: [],
    week: [],
    soon: [],
  };
  for (const event of onSaleNow(events, now)) {
    groups[posterTabOf(event, now)].push(event);
  }
  return groups;
}

export function nextNonEmptyTab(
  groups: Record<PosterTab, TicketEvent[]>,
  after: PosterTab,
): PosterTab | null {
  const start = POSTER_TABS.findIndex((tab) => tab.value === after);
  const next = POSTER_TABS.slice(start + 1).find(
    (tab) => groups[tab.value].length > 0,
  );
  return next?.value ?? null;
}

export function firstNonEmptyTab(
  groups: Record<PosterTab, TicketEvent[]>,
): PosterTab {
  return (
    POSTER_TABS.find((tab) => groups[tab.value].length > 0)?.value ?? 'now'
  );
}
