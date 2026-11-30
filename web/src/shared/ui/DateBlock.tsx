import { dateParts } from '../lib/dates';

export function DateBlock({ iso }: { iso: string }) {
  const { month, day, year } = dateParts(iso);

  return (
    <time
      dateTime={iso}
      className="flex w-16 shrink-0 flex-col items-center self-start rounded-lg bg-slate-100 py-2 leading-tight text-slate-900"
    >
      <span className="text-xs font-semibold text-brand-800 uppercase">
        {month}
      </span>{' '}
      <span className="text-2xl font-bold">{day}</span>{' '}
      <span className="text-xs text-slate-600">{year}</span>
    </time>
  );
}
