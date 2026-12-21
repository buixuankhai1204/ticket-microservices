import { Link, useSearchParams } from 'react-router';
import { DateFilter } from '@/features/events/components/DateFilter';
import { DateRangeFields } from '@/features/events/components/DateRangeFields';
import { EventList } from '@/features/events/components/EventList';
import { EventSearch } from '@/features/events/components/EventSearch';
import { EventShowcase } from '@/features/events/components/EventShowcase';
import { readSort } from '@/features/events/model/sorting';
import { readWhen, type When } from '@/features/events/model/when';
import { useOffsetParam } from '@/shared/lib/useOffsetParam';
import { buttonClass } from '@/shared/ui/Button';
import { PageHeading } from '@/shared/ui/PageHeading';

const dateTitles: Record<Exclude<When, 'any'>, string> = {
  today: 'Events today',
  weekend: 'Events this weekend',
  month: 'Events in the next 30 days',
  range: 'Events on chosen dates',
};

export function EventsPage() {
  const [params, setParams] = useSearchParams();
  const [offset, setOffset] = useOffsetParam();
  const upcoming = params.get('upcoming') === 'true';
  const query = params.get('q')?.trim() ?? '';
  const when = readWhen(params.get('when'));
  const sort = readSort(params.get('sort'));
  const range = {
    from: params.get('from') ?? '',
    to: params.get('to') ?? '',
  };

  const setFilter = (name: string, value: string | null) =>
    setParams((current) => {
      const next = new URLSearchParams(current);
      next.delete('offset');
      if (value) {
        next.set(name, value);
      } else {
        next.delete(name);
      }
      return next;
    });

  const dates = (
    <DateFilter
      value={when}
      onChange={(next) => setFilter('when', next === 'any' ? null : next)}
    />
  );
  const upcomingOnly = (
    <label className="flex min-h-10 items-center gap-2 text-small">
      <input
        type="checkbox"
        className="size-4 accent-primary"
        checked={upcoming}
        onChange={(change) =>
          setFilter('upcoming', change.target.checked ? 'true' : null)
        }
      />
      Upcoming only
    </label>
  );

  const filtering = query !== '' || when !== 'any';
  let title = 'Events';
  if (query) {
    title = `Results for “${query}”`;
  } else if (when !== 'any') {
    title = dateTitles[when];
  }

  return (
    <div className="flex flex-col gap-4">
      <PageHeading title={title}>
        {filtering && (
          <Link to="/" className={buttonClass('ghost')}>
            Clear filters
          </Link>
        )}
      </PageHeading>
      <div className="flex flex-wrap items-center justify-between gap-3">
        {dates}
        {query && when === 'any' && upcomingOnly}
      </div>
      {when === 'range' && (
        <DateRangeFields
          range={range}
          onChange={(end, day) => setFilter(end, day || null)}
        />
      )}
      {filtering ? (
        <EventSearch
          query={query}
          when={when}
          range={range}
          sort={sort}
          onSortChange={(next) =>
            setFilter('sort', next === 'soonest' ? null : next)
          }
          upcoming={upcoming}
          offset={offset}
          onOffsetChange={setOffset}
        />
      ) : (
        <div className="flex flex-col gap-6">
          {offset === 0 && <EventShowcase />}
          <section
            aria-labelledby="all-heading"
            className="flex flex-col gap-3"
          >
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 id="all-heading" className="text-title font-semibold">
                All events
              </h2>
              {upcomingOnly}
            </div>
            <EventList
              upcoming={upcoming}
              offset={offset}
              onOffsetChange={setOffset}
            />
          </section>
        </div>
      )}
    </div>
  );
}
