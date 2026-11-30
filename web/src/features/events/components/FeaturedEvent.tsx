import { Link } from 'react-router';
import { formatCardTime } from '@/shared/lib/dates';
import { buttonClass } from '@/shared/ui/Button';
import type { TicketEvent } from '../api/events';
import { PosterArt } from '@/shared/ui/PosterArt';

export function FeaturedEvent({ event }: { event: TicketEvent }) {
  return (
    <section
      aria-labelledby="featured-heading"
      className="relative isolate flex min-h-64 flex-col justify-end overflow-hidden rounded-2xl text-white sm:min-h-80"
    >
      <PosterArt seed={event.id} className="absolute inset-0 -z-20" />
      <div className="absolute inset-0 -z-10 bg-linear-to-t from-black/80 to-transparent" />
      <div className="flex flex-col items-start gap-2 p-5 sm:p-8">
        <p className="text-xs font-semibold tracking-widest uppercase">
          Next up
        </p>
        <h2
          id="featured-heading"
          className="text-2xl font-extrabold break-words sm:text-4xl"
        >
          {event.name}
        </h2>
        <p className="text-sm break-words">
          {formatCardTime(event.starts_at)} · {event.venue}
        </p>
        <Link
          to={`/events/${event.id}`}
          aria-label={`Find tickets for ${event.name}`}
          className={buttonClass('inverse', 'mt-2')}
        >
          Find tickets
        </Link>
      </div>
    </section>
  );
}
