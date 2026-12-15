import { Link } from 'react-router';
import { formatCardTime } from '@/shared/lib/dates';
import { buttonClass } from '@/shared/ui/Button';
import { PosterArt } from '@/shared/ui/PosterArt';
import type { TicketEvent } from '../api/events';

export function FeaturedEvent({ event }: { event: TicketEvent }) {
  return (
    <div className="relative isolate flex min-h-72 flex-col justify-end overflow-hidden rounded-panel text-chrome-ink sm:min-h-96">
      <PosterArt seed={event.id} className="absolute inset-0 -z-20" />
      <div className="absolute inset-0 -z-10 bg-linear-to-t from-chrome/90 via-chrome/40 to-transparent" />
      <div className="flex flex-col items-start gap-2 p-5 pb-14 sm:p-8 sm:pb-14">
        <p className="text-caption font-semibold tracking-widest uppercase">
          Next up
        </p>
        <h2 className="text-heading font-extrabold break-words sm:text-display">
          {event.name}
        </h2>
        <p className="text-small break-words">
          {formatCardTime(event.starts_at)} · {event.venue}
        </p>
        <Link
          to={`/events/${encodeURIComponent(event.id)}`}
          aria-label={`Book now: ${event.name}`}
          className={buttonClass('inverse', 'mt-2')}
        >
          Book now
        </Link>
      </div>
    </div>
  );
}
