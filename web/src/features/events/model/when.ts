import type { TicketEvent } from '../api/events';

export const WHEN_OPTIONS = [
  { value: 'any', label: 'Any date' },
  { value: 'today', label: 'Today' },
  { value: 'weekend', label: 'This weekend' },
  { value: 'month', label: 'Next 30 days' },
] as const;

export type When = (typeof WHEN_OPTIONS)[number]['value'];

export function readWhen(value: string | null): When {
  return WHEN_OPTIONS.find((option) => option.value === value)?.value ?? 'any';
}

function window(when: Exclude<When, 'any'>, now: number) {
  const today = new Date(now);
  const midnight = (daysAhead: number) =>
    new Date(
      today.getFullYear(),
      today.getMonth(),
      today.getDate() + daysAhead,
    ).getTime();

  if (when === 'today') {
    return { from: now, to: midnight(1) };
  }
  if (when === 'month') {
    return { from: now, to: midnight(31) };
  }
  const weekday = today.getDay();
  const toSaturday = weekday === 0 ? 0 : 6 - weekday;
  const toMonday = weekday === 0 ? 1 : 8 - weekday;
  return { from: Math.max(now, midnight(toSaturday)), to: midnight(toMonday) };
}

export function happensWithin(
  event: Pick<TicketEvent, 'starts_at' | 'ends_at'>,
  when: When,
  now = Date.now(),
): boolean {
  if (when === 'any') {
    return true;
  }
  const { from, to } = window(when, now);
  return Date.parse(event.ends_at) > from && Date.parse(event.starts_at) < to;
}
