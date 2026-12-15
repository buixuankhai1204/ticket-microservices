import { Link } from 'react-router';
import { EmptyState } from '@/shared/ui/EmptyState';
import type { AdminEvent } from '../model/event';
import { sellThrough } from '../model/overview';

export function TopEvents({ events }: { events: AdminEvent[] }) {
  if (events.length === 0) {
    return <EmptyState title="No seats sold yet." />;
  }
  const most = Math.max(...events.map(({ seats }) => seats.booked));
  return (
    <ol className="flex flex-col gap-3 rounded-card border border-line bg-surface p-4">
      {events.map((event) => (
        <li key={event.id} className="flex flex-col gap-1">
          <div className="flex flex-wrap items-baseline justify-between gap-2 text-small">
            <Link
              to={`/admin/events/${event.id}`}
              className="font-medium break-words underline"
            >
              {event.name}
            </Link>
            <span className="tabular-nums text-ink-muted">
              {event.seats.booked} of {event.seats.capacity} seats sold (
              {sellThrough(event.seats)}%)
            </span>
          </div>
          <div aria-hidden="true" className="h-2 rounded-pill bg-line">
            <div
              className="h-2 rounded-pill bg-primary"
              style={{ width: `${(event.seats.booked * 100) / most}%` }}
            />
          </div>
        </li>
      ))}
    </ol>
  );
}
