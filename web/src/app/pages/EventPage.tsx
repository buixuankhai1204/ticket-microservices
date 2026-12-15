import { useEffect } from 'react';
import { useSearchParams } from 'react-router';
import { EventMenu } from '@/features/addons/components/EventMenu';
import type { TicketEvent } from '@/features/events/api/events';
import { EventAbout } from '@/features/events/components/EventAbout';
import { EventBanner } from '@/features/events/components/EventBanner';
import { NotBookableNotice } from '@/features/events/components/NotBookableNotice';
import { MoreAtVenue } from '@/features/events/components/MoreAtVenue';
import { whyNotBookable } from '@/features/events/model/whyNotBookable';
import { SeatAvailability } from '@/features/seats/components/SeatAvailability';
import { formatEventTime } from '@/shared/lib/dates';
import {
  HIDE_BOOK_BAR_WHILE_CHOOSING_SEATS,
  StickyBar,
} from '@/shared/ui/StickyBar';
import { cn } from '@/shared/ui/cn';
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
      setParams(
        (previous) => {
          const next = new URLSearchParams(previous);
          next.delete('tab');
          return next;
        },
        { replace: true },
      );
    }
  }, [unknownTab, setParams]);

  return (
    <div
      className={cn('flex flex-col gap-6', HIDE_BOOK_BAR_WHILE_CHOOSING_SEATS)}
    >
      <EventBanner
        event={event}
        action={
          notBookable ? (
            <NotBookableNotice event={event} />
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
