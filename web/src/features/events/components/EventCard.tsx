import { Link } from 'react-router';
import { formatCardTime } from '@/shared/lib/dates';
import { PosterArt } from '@/shared/ui/PosterArt';
import type { TicketEvent } from '../api/events';
import { EventStatusBadge } from './EventStatusBadge';

export function EventCard({ event }: { event: TicketEvent }) {
  return (
    <Link
      to={`/events/${encodeURIComponent(event.id)}`}
      className="group flex h-full flex-col gap-2 rounded-card focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
    >
      <span className="relative block overflow-hidden rounded-card shadow-raised">
        <PosterArt
          seed={event.id}
          className="aspect-2/3 w-full transition-transform duration-(--duration-base) ease-standard group-hover:scale-105"
        />
        <span className="absolute top-2 left-2">
          <EventStatusBadge event={event} />
        </span>
      </span>
      <span className="flex flex-col gap-0.5">
        <span className="font-semibold break-words group-hover:underline">
          {event.name}
        </span>
        <span className="text-caption font-medium text-primary">
          {formatCardTime(event.starts_at)}
        </span>
        <span className="text-small break-words text-ink-muted">
          {event.venue}
        </span>
      </span>
    </Link>
  );
}
