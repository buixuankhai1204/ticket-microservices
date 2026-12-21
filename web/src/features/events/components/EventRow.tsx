import { Link } from 'react-router';
import { formatWeekdayTime } from '@/shared/lib/dates';
import { buttonClass } from '@/shared/ui/Button';
import { DateBlock } from '@/shared/ui/DateBlock';
import type { TicketEvent } from '../api/events';
import { isBookable } from '../model/ended';
import { EventStatusBadge } from './EventStatusBadge';

export function EventRow({ event }: { event: TicketEvent }) {
  const bookable = isBookable(event);

  return (
    <Link
      to={`/events/${event.id}`}
      className="group flex flex-wrap items-center gap-x-4 gap-y-2 p-4 hover:bg-primary-soft focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-focus"
    >
      <DateBlock iso={event.starts_at} />
      <span className="flex min-w-0 flex-1 basis-48 flex-col items-start gap-0.5">
        <span className="text-small text-ink-muted">
          {formatWeekdayTime(event.starts_at)}
        </span>
        <span className="font-semibold break-words">{event.name}</span>
        <span className="text-small break-words text-ink-muted">
          {event.venue}
        </span>
        <EventStatusBadge event={event} />
      </span>
      <span
        className={buttonClass(
          bookable ? 'primary' : 'secondary',
          'w-full sm:w-auto',
        )}
      >
        {bookable ? 'Find tickets' : 'View event'}
      </span>
    </Link>
  );
}
