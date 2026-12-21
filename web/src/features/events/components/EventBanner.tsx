import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { formatEventTime } from '@/shared/lib/dates';
import { DateBlock } from '@/shared/ui/DateBlock';
import { PageHeading } from '@/shared/ui/PageHeading';
import type { TicketEvent } from '../api/events';
import { hasEnded } from '../model/ended';
import { CalendarButton } from './CalendarButton';
import { EventStatusBadge } from './EventStatusBadge';
import { PosterArt } from '@/shared/ui/PosterArt';
import { ShareButton } from './ShareButton';

export function EventBanner({
  event,
  action,
}: {
  event: TicketEvent;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-col gap-3">
      <nav aria-label="Breadcrumb" className="text-small">
        <ol className="flex flex-wrap gap-2">
          <li>
            <Link to="/" className="underline">
              Home
            </Link>
          </li>
          <li aria-hidden="true">/</li>
          <li aria-current="page" className="break-all text-ink-muted">
            {event.name}
          </li>
        </ol>
      </nav>
      <div className="relative isolate overflow-hidden rounded-panel text-chrome-ink">
        <PosterArt seed={event.id} className="absolute inset-0 -z-20" />
        <div className="absolute inset-0 -z-10 bg-chrome/55" />
        <div className="flex flex-wrap items-start gap-4 p-5 sm:p-8 md:min-h-72 md:items-end md:p-10">
          <DateBlock iso={event.starts_at} />
          <div className="flex min-w-0 flex-1 basis-56 flex-col gap-3">
            <PageHeading title={event.name} />
            {event.status !== 'on_sale' && (
              <div>
                <EventStatusBadge event={event} />
              </div>
            )}
            <dl className="grid grid-cols-[max-content_1fr] gap-x-4 gap-y-1 text-small">
              <dt className="font-semibold">Venue</dt>
              <dd className="break-words">
                <Link
                  to={`/?${new URLSearchParams({ q: event.venue })}`}
                  className="underline focus-visible:outline-2 focus-visible:outline-chrome-ink"
                >
                  {event.venue}
                </Link>
              </dd>
              <dt className="font-semibold">Starts</dt>
              <dd>{formatEventTime(event.starts_at)}</dd>
              <dt className="font-semibold">Ends</dt>
              <dd>{formatEventTime(event.ends_at)}</dd>
            </dl>
            <div className="flex flex-wrap gap-2">
              {!hasEnded(event) && event.status !== 'cancelled' && (
                <CalendarButton event={event} variant="inverse" />
              )}
              <ShareButton event={event} variant="outlineInverse" />
            </div>
            {action}
          </div>
        </div>
      </div>
    </div>
  );
}
