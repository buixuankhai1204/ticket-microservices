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

export function formatDateTime(iso: string): string {
  return dateTime.format(new Date(iso));
}

export function formatEventTime(iso: string): string {
  return zonedDateTime.format(new Date(iso));
}

export function deviceTimeZone(): string {
  return dateTime.resolvedOptions().timeZone;
}
