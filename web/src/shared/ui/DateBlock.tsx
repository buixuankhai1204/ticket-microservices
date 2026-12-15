import { dateParts } from '../lib/dates';

export function DateBlock({ iso }: { iso: string }) {
  const { month, day, year } = dateParts(iso);

  return (
    <time
      dateTime={iso}
      className="flex w-16 shrink-0 flex-col items-center self-start rounded-card bg-surface-muted py-2 leading-tight text-ink"
    >
      <span className="text-caption font-semibold text-primary-hover uppercase">
        {month}
      </span>{' '}
      <span className="text-heading font-bold">{day}</span>{' '}
      <span className="text-caption text-ink-muted">{year}</span>
    </time>
  );
}
