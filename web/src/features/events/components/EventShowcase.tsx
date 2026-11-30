import { Skeleton } from '@/shared/ui/Skeleton';
import { useAllEvents } from '../api/events';
import { hasEnded } from '../model/ended';
import { soonestFirst } from '../model/search';
import { EventCard } from './EventCard';
import { FeaturedEvent } from './FeaturedEvent';

const SOON_SHOWN = 6;

export function EventShowcase() {
  const { data, isPending } = useAllEvents(true);

  if (isPending) {
    return <Skeleton className="h-64 w-full rounded-2xl sm:h-80" />;
  }
  const coming = soonestFirst(
    (data?.events ?? []).filter((event) => !hasEnded(event)),
  );
  const [featured, ...rest] = coming;
  if (!featured) {
    return null;
  }
  const soon = rest.slice(0, SOON_SHOWN);

  return (
    <div className="flex flex-col gap-6">
      <FeaturedEvent event={featured} />
      {soon.length > 0 && (
        <section aria-labelledby="soon-heading" className="flex flex-col gap-3">
          <h2 id="soon-heading" className="text-xl font-semibold">
            Happening soon
          </h2>
          <ul className="flex snap-x gap-4 overflow-x-auto pb-2">
            {soon.map((event) => (
              <li key={event.id} className="w-64 shrink-0 snap-start">
                <EventCard event={event} />
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
