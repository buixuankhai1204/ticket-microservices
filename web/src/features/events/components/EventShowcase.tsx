import { useMemo } from 'react';
import { Skeleton } from '@/shared/ui/Skeleton';
import { useAllEvents } from '../api/events';
import { groupByPosterTab, heroEvents, onSaleNow } from '../model/home';
import { HeroCarousel } from './HeroCarousel';
import { PosterTabs } from './PosterTabs';
import { QuickBookingBar } from './QuickBookingBar';

export function EventShowcase() {
  const { data, dataUpdatedAt, isPending } = useAllEvents(true);
  const shown = useMemo(() => {
    const now = dataUpdatedAt || 0;
    const events = data?.events ?? [];
    return {
      hero: heroEvents(events, now),
      bookable: onSaleNow(events, now),
      groups: groupByPosterTab(events, now),
    };
  }, [data, dataUpdatedAt]);

  if (isPending) {
    return <Skeleton className="h-72 w-full rounded-panel sm:h-96" />;
  }
  if (shown.bookable.length === 0) {
    return null;
  }

  return (
    <div className="flex flex-col gap-6">
      <HeroCarousel events={shown.hero} />
      <QuickBookingBar events={shown.bookable} />
      <section
        aria-labelledby="posters-heading"
        className="flex flex-col gap-3"
      >
        <h2 id="posters-heading" className="text-title font-semibold">
          Browse by date
        </h2>
        <PosterTabs groups={shown.groups} />
      </section>
    </div>
  );
}
