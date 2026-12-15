import { useId } from 'react';
import type { Booking } from '@/features/bookings/api/bookings';
import { BookingCard } from '@/features/bookings/components/BookingCard';
import { useEventsById } from '@/features/events/api/events';
import { EventNameLink } from '@/features/events/components/EventName';
import { DateBlock } from '@/shared/ui/DateBlock';
import {
  byStart,
  isMuted,
  walletGroupOf,
  type WalletGroup,
} from './walletGroups';

type Lookup = ReturnType<typeof useEventsById>;

const groups: { key: WalletGroup; title: string }[] = [
  { key: 'upcoming', title: 'Upcoming' },
  { key: 'past', title: 'Past and cancelled' },
  { key: 'unknown', title: 'Event details unavailable' },
];

function Group({
  group,
  title,
  bookings,
  events,
}: {
  group: WalletGroup;
  title: string;
  bookings: Booking[];
  events: Lookup;
}) {
  const id = useId();

  return (
    <section aria-labelledby={id} className="flex flex-col gap-3">
      <h2 id={id} className="text-title font-semibold">
        {title}
      </h2>
      <ul className="flex flex-col gap-4">
        {bookings.map((booking) => {
          const lookup = events.get(booking.event_id);
          const event = lookup?.data;
          return (
            <BookingCard
              key={booking.id}
              booking={booking}
              muted={isMuted(group)}
              date={event && <DateBlock iso={event.starts_at} />}
              title={
                <EventNameLink eventId={booking.event_id} lookup={lookup} />
              }
              eventName={event?.name}
              venue={event?.venue}
            />
          );
        })}
      </ul>
    </section>
  );
}

export function BookingGroups({ bookings }: { bookings: Booking[] }) {
  const events = useEventsById(bookings.map((booking) => booking.event_id));

  return (
    <div className="flex flex-col gap-8">
      {groups.map(({ key, title }) => {
        const inGroup = bookings
          .filter(
            (booking) =>
              walletGroupOf(booking, events.get(booking.event_id)) === key,
          )
          .sort(
            byStart(
              (booking) => events.get(booking.event_id),
              key === 'past' ? 'latest' : 'soonest',
            ),
          );
        return inGroup.length > 0 ? (
          <Group
            key={key}
            group={key}
            title={title}
            bookings={inGroup}
            events={events}
          />
        ) : null;
      })}
    </div>
  );
}
