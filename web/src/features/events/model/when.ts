import type { TicketEvent } from '../api/events';

export const WHEN_OPTIONS = [
  { value: 'any', label: 'Any date' },
  { value: 'today', label: 'Today' },
  { value: 'weekend', label: 'This weekend' },
  { value: 'month', label: 'Next 30 days' },
  { value: 'range', label: 'Choose dates' },
] as const;

export type When = (typeof WHEN_OPTIONS)[number]['value'];

export function readWhen(value: string | null): When {
  return WHEN_OPTIONS.find((option) => option.value === value)?.value ?? 'any';
}

export interface DateRange {
  from: string;
  to: string;
}

function dayStart(day: string, daysAhead = 0): number | undefined {
  const [, year, month, date] = /^(\d{4})-(\d{2})-(\d{2})$/.exec(day) ?? [];
  if (!year || !month || !date) {
    return undefined;
  }
  return new Date(
    Number(year),
    Number(month) - 1,
    Number(date) + daysAhead,
  ).getTime();
}

export function isReversed({ from, to }: DateRange): boolean {
  const start = dayStart(from);
  const end = dayStart(to);
  return start !== undefined && end !== undefined && end < start;
}

type Window = Exclude<When, 'any' | 'range'>;

function window(when: Window, now: number) {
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

type Timed = Pick<TicketEvent, 'starts_at' | 'ends_at'>;

function overlaps(event: Timed, from: number, to: number): boolean {
  return Date.parse(event.ends_at) > from && Date.parse(event.starts_at) < to;
}

export function happensWithin(
  event: Timed,
  when: Exclude<When, 'range'>,
  now = Date.now(),
): boolean {
  if (when === 'any') {
    return true;
  }
  const { from, to } = window(when, now);
  return overlaps(event, from, to);
}

export function happensBetween(event: Timed, range: DateRange): boolean {
  return overlaps(
    event,
    dayStart(range.from) ?? Number.NEGATIVE_INFINITY,
    dayStart(range.to, 1) ?? Number.POSITIVE_INFINITY,
  );
}
