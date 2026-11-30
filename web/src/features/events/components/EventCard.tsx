import { Link } from 'react-router';
import { formatCardTime } from '@/shared/lib/dates';
import type { TicketEvent } from '../api/events';
import { EventStatusBadge } from './EventStatusBadge';
import { PosterArt } from '@/shared/ui/PosterArt';

export function EventCard({ event }: { event: TicketEvent }) {
  return (
    <Link
      to={`/events/${event.id}`}
      className="group flex h-full flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs hover:border-brand-700 hover:shadow-md focus-visible:outline-2 focus-visible:outline-brand-700"
    >
      <span className="relative block">
        <PosterArt seed={event.id} className="aspect-video w-full" />
        <span className="absolute bottom-2 left-2">
          <EventStatusBadge event={event} />
        </span>
      </span>
      <span className="flex flex-col gap-1 p-3">
        <span className="text-xs font-medium text-brand-800 uppercase">
          {formatCardTime(event.starts_at)}
        </span>
        <span className="font-semibold break-words group-hover:underline">
          {event.name}
        </span>
        <span className="text-sm break-words text-slate-600">
          {event.venue}
        </span>
      </span>
    </Link>
  );
}
