const dateTime = new Intl.DateTimeFormat(undefined, {
  dateStyle: 'medium',
  timeStyle: 'short',
});

const zonedDateTime = new Intl.DateTimeFormat(undefined, {
  year: 'numeric',
  month: 'short',
  day: 'numeric',
  hour: 'numeric',
  minute: '2-digit',
  timeZoneName: 'short',
});

const cardTime = new Intl.DateTimeFormat(undefined, {
  weekday: 'short',
  year: 'numeric',
  month: 'short',
  day: 'numeric',
  hour: 'numeric',
  minute: '2-digit',
  timeZoneName: 'short',
});

export function formatCardTime(iso: string): string {
  return cardTime.format(new Date(iso));
}

export function isToday(iso: string, now = Date.now()): boolean {
  return new Date(iso).toDateString() === new Date(now).toDateString();
}

const month = new Intl.DateTimeFormat(undefined, { month: 'short' });
const weekdayTime = new Intl.DateTimeFormat(undefined, {
  weekday: 'short',
  hour: 'numeric',
  minute: '2-digit',
  timeZoneName: 'short',
});

export function dateParts(iso: string) {
  const date = new Date(iso);
  return {
    month: month.format(date),
    day: date.getDate(),
    year: date.getFullYear(),
  };
}

export function formatWeekdayTime(iso: string): string {
  return weekdayTime.format(new Date(iso));
}

export function formatDateTime(iso: string): string {
  return dateTime.format(new Date(iso));
}

export function formatEventTime(iso: string): string {
  return zonedDateTime.format(new Date(iso));
}

export function deviceTimeZone(): string {
  return dateTime.resolvedOptions().timeZone;
}

export function parseTime(iso: string): number | null {
  const time = Date.parse(iso);
  return Number.isNaN(time) ? null : time;
}
