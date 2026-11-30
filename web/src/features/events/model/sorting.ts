import type { TicketEvent } from '../api/events';
import { hasEnded } from './ended';
import { soonestFirst } from './search';

export const SORT_OPTIONS = [
  { value: 'soonest', label: 'Soonest first' },
  { value: 'latest', label: 'Latest first' },
  { value: 'name', label: 'Name' },
] as const;

export type Sort = (typeof SORT_OPTIONS)[number]['value'];

export function readSort(value: string | null): Sort {
  return (
    SORT_OPTIONS.find((option) => option.value === value)?.value ?? 'soonest'
  );
}

const names = new Intl.Collator(undefined, { numeric: true });
const month = new Intl.DateTimeFormat(undefined, {
  month: 'long',
  year: 'numeric',
});

export function sortEvents(events: TicketEvent[], sort: Sort): TicketEvent[] {
  if (sort === 'soonest') {
    return soonestFirst(events);
  }
  return events.toSorted((a, b) =>
    sort === 'name'
      ? names.compare(a.name, b.name)
      : Date.parse(b.starts_at) - Date.parse(a.starts_at),
  );
}

export interface EventGroup {
  title: string | null;
  events: TicketEvent[];
}

export function groupEvents(
  events: TicketEvent[],
  sort: Sort,
  now = Date.now(),
): EventGroup[] {
  const groups: EventGroup[] = [];
  for (const event of events) {
    let title: string | null = null;
    if (sort === 'soonest' && hasEnded(event, now)) {
      title = 'Past events';
    } else if (sort !== 'name') {
      title = month.format(new Date(event.starts_at));
    }
    const last = groups.at(-1);
    if (last && last.title === title) {
      last.events.push(event);
    } else {
      groups.push({ title, events: [event] });
    }
  }
  return groups;
}
