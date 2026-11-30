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
              className="flex flex-col-reverse rounded-lg border border-slate-200 bg-white p-4"
            >
              <dt className="text-sm text-slate-600">{label}</dt>
              <dd className="text-3xl font-semibold">
                {value.toLocaleString()}
              </dd>
            </div>
          ))}
        </dl>
      )}
    </AnalyticsResult>
  );
}
