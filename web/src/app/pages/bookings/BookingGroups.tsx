import { useId } from 'react';
import type { Booking } from '@/features/bookings/api/bookings';
import { BookingCard } from '@/features/bookings/components/BookingCard';
import { useEventsById } from '@/features/events/api/events';
import { EventNameLink } from '@/features/events/components/EventName';
import { hasEnded } from '@/features/events/model/ended';
import { DateBlock } from '@/shared/ui/DateBlock';

type Lookup = ReturnType<typeof useEventsById>;

const groups = [
  { key: 'upcoming', title: 'Upcoming' },
  { key: 'past', title: 'Past events' },
  { key: 'unknown', title: 'Event details unavailable' },
] as const;

function groupOf(booking: Booking, events: Lookup) {
  const lookup = events.get(booking.event_id);
  if (lookup?.data) {
    return hasEnded(lookup.data) ? 'past' : 'upcoming';
  }
  return lookup && lookup.errorUpdateCount > 0 ? 'unknown' : 'upcoming';
}

function Group({
  title,
  bookings,
  events,
}: {
  title: string;
  bookings: Booking[];
  events: Lookup;
}) {
  const id = useId();

  return (
    <section aria-labelledby={id} className="flex flex-col gap-3">
      <h2 id={id} className="text-xl font-semibold">
        {title}
      </h2>
      <ul className="flex flex-col gap-3">
        {bookings.map((booking) => {
          const lookup = events.get(booking.event_id);
          const event = lookup?.data;
          return (
            <BookingCard
              key={booking.id}
              booking={booking}
              date={event && <DateBlock iso={event.starts_at} />}
              title={
                <EventNameLink eventId={booking.event_id} lookup={lookup} />
              }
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
    <div className="flex flex-col gap-6">
      {groups.map(({ key, title }) => {
        const inGroup = bookings.filter(
          (booking) => groupOf(booking, events) === key,
        );
        return inGroup.length > 0 ? (
          <Group key={key} title={title} bookings={inGroup} events={events} />
        ) : null;
      })}
    </div>
  );
}
