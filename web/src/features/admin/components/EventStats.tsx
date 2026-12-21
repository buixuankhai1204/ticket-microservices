import { useEventStats } from '../api/analytics';
import { AnalyticsResult } from './AnalyticsResult';

export function EventStats({ eventId }: { eventId: string }) {
  const stats = useEventStats(eventId);

  return (
    <AnalyticsResult query={stats}>
      {(data) => (
        <dl className="grid grid-cols-2 gap-3">
          {(
            [
              ['Confirmed bookings', data.confirmed],
              ['Cancelled bookings', data.cancelled],
            ] as const
          ).map(([label, value]) => (
            <div
              key={label}
              className="flex flex-col-reverse rounded-card border border-line bg-surface p-4"
            >
              <dt className="text-small text-ink-muted">{label}</dt>
              <dd className="text-stat font-semibold">
                {value.toLocaleString()}
              </dd>
            </div>
          ))}
        </dl>
      )}
    </AnalyticsResult>
  );
}
