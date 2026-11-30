import { Link, useSearchParams } from 'react-router';
import { EventList } from '@/features/events/components/EventList';
import { EventSearch } from '@/features/events/components/EventSearch';
import { EventShowcase } from '@/features/events/components/EventShowcase';
import { useOffsetParam } from '@/shared/lib/useOffsetParam';
import { buttonClass } from '@/shared/ui/Button';
import { PageHeading } from '@/shared/ui/PageHeading';

export function EventsPage() {
  const [params, setParams] = useSearchParams();
  const [offset, setOffset] = useOffsetParam();
  const upcoming = params.get('upcoming') === 'true';
  const query = params.get('q')?.trim() ?? '';

  const showUpcomingOnly = (only: boolean) =>
    setParams((current) => {
      const next = new URLSearchParams(current);
      next.delete('offset');
      if (only) {
        next.set('upcoming', 'true');
      } else {
        next.delete('upcoming');
      }
      return next;
    });

  const filter = (
    <label className="flex min-h-10 items-center gap-2 text-sm">
      <input
        type="checkbox"
        className="size-4 accent-indigo-700"
        checked={upcoming}
        onChange={(change) => showUpcomingOnly(change.target.checked)}
      />
      Upcoming only
    </label>
  );

  if (query) {
    return (
      <div className="flex flex-col gap-4">
        <PageHeading title={`Results for “${query}”`}>
          <div className="flex flex-wrap items-center gap-3">
            <Link to="/" className={buttonClass('ghost')}>
              Clear search
            </Link>
            {filter}
          </div>
        </PageHeading>
        <EventSearch
          query={query}
          upcoming={upcoming}
          offset={offset}
          onOffsetChange={setOffset}
        />
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-6">
      <PageHeading title="Events" />
      {offset === 0 && <EventShowcase />}
      <section aria-labelledby="all-heading" className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 id="all-heading" className="text-xl font-semibold">
            All events
          </h2>
          {filter}
        </div>
        <EventList
          upcoming={upcoming}
          offset={offset}
          onOffsetChange={setOffset}
        />
      </section>
    </div>
  );
}
