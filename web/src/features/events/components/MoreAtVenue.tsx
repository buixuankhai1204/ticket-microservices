import { useAllEvents, type TicketEvent } from '../api/events';
import { hasEnded } from '../model/ended';
import { soonestFirst } from '../model/search';
import { EventGrid } from './EventGrid';

const SHOWN = 3;

export function MoreAtVenue({ event }: { event: TicketEvent }) {
  const { data } = useAllEvents(true);
  const others = soonestFirst(
    (data?.events ?? []).filter(
      (other) =>
        other.id !== event.id &&
        other.venue === event.venue &&
        !hasEnded(other),
    ),
  ).slice(0, SHOWN);

  if (others.length === 0) {
    return null;
  }
  return (
    <section aria-labelledby="venue-heading" className="flex flex-col gap-3">
      <h2 id="venue-heading" className="text-title font-semibold">
        More at this venue
      </h2>
      <EventGrid events={others} />
    </section>
  );
}
