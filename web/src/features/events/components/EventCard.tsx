import { Link } from 'react-router';
import { formatEventTime } from '@/shared/lib/dates';
import { Badge } from '@/shared/ui/Badge';
import type { TicketEvent } from '../api/events';
import { hasEnded } from '../model/ended';

export function EventCard({ event }: { event: TicketEvent }) {
  return (
    <Link
      to={`/events/${event.id}`}
      className="flex h-full flex-col gap-1 rounded-lg border border-slate-200 bg-white p-4 hover:border-indigo-700 focus-visible:outline-2 focus-visible:outline-indigo-700"
    >
      <span className="font-semibold break-words">{event.name}</span>
      {hasEnded(event) && (
        <span>
          <Badge tone="neutral">Ended</Badge>
        </span>
      )}
      <span className="text-sm break-words">{event.venue}</span>
      <span className="text-sm text-slate-600">
        {formatEventTime(event.starts_at)}
      </span>
    </Link>
  );
}
