import { useEffect } from 'react';
import { useSearchParams } from 'react-router';
import { EventMenu } from '@/features/addons/components/EventMenu';
import type { TicketEvent } from '@/features/events/api/events';
import { EventAbout } from '@/features/events/components/EventAbout';
import { EventBanner } from '@/features/events/components/EventBanner';
import { MoreAtVenue } from '@/features/events/components/MoreAtVenue';
import { whyNotBookable } from '@/features/events/model/whyNotBookable';
import { SeatAvailability } from '@/features/seats/components/SeatAvailability';
import { formatEventTime } from '@/shared/lib/dates';
import { Notice } from '@/shared/ui/Notice';
import { StickyBar } from '@/shared/ui/StickyBar';
import { Tabs } from '@/shared/ui/Tabs';
import { BookTicketsLink } from './event/BookTicketsLink';
import { EventGate } from './event/EventGate';
import { EventSeats } from './event/EventSeats';

function EventDetails({ event }: { event: TicketEvent }) {
  const [params, setParams] = useSearchParams();
  const notBookable = whyNotBookable(event);

  const tabs = [
    {
      value: 'about',
      label: 'About',
      content: <EventAbout description={event.description} />,
    },
    ...(notBookable
      ? []
      : [
          {
            value: 'food',
            label: 'Food and drinks',
            content: <EventMenu eventId={event.id} />,
          },
        ]),
  ];

  const requested = params.get('tab');
  const unknownTab =
    requested !== null && !tabs.some((tab) => tab.value === requested);

  useEffect(() => {
    if (unknownTab) {
      setParams({}, { replace: true });
    }
  }, [unknownTab, setParams]);

  return (
    <div className="flex flex-col gap-6 [&:has([data-sticky-bar]:not([data-sticky-kind=book]))_[data-sticky-kind=book]]:hidden">
      <EventBanner
        event={event}
        action={
          notBookable ? (
            <Notice tone="warning">
              <p>{notBookable}</p>
              {event.status === 'cancelled' && event.cancel_reason && (
                <p className="mt-1 break-words whitespace-pre-wrap">
                  Reason: {event.cancel_reason}
                </p>
              )}
            </Notice>
          ) : (
            <div className="max-md:hidden">
              <BookTicketsLink eventId={event.id} variant="inverse" />
            </div>
          )
        }
      />
      {!notBookable && (
        <>
          <SeatAvailability eventId={event.id} />
          <EventSeats key={event.id} eventId={event.id} />
        </>
      )}
      <Tabs
        key={`tabs-${event.id}`}
        label="Event sections"
        value={unknownTab ? '' : (requested ?? '')}
        onChange={(tab) => setParams({ tab }, { replace: true })}
        tabs={tabs}
      />
      <MoreAtVenue event={event} />
      {!notBookable && (
        <StickyBar below="md" kind="book">
          <p className="min-w-0 text-small break-words">
            <span className="block font-semibold">{event.name}</span>
            <span className="text-ink-muted">
              {formatEventTime(event.starts_at)}
            </span>
          </p>
          <BookTicketsLink eventId={event.id} variant="primary" />
        </StickyBar>
      )}
    </div>
  );
}

export function EventPage() {
  return (
    <EventGate>
      {(event) => <EventDetails key={event.id} event={event} />}
    </EventGate>
  );
}
