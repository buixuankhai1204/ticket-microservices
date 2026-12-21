import { Link, useSearchParams } from 'react-router';
import { EventsTable } from '@/features/event-admin/components/EventsTable';
import {
  readEventListFilter,
  type EventListFilter,
} from '@/features/event-admin/model/filters';
import { useOffsetParam } from '@/shared/lib/useOffsetParam';
import { buttonClass } from '@/shared/ui/Button';
import { PageHeading } from '@/shared/ui/PageHeading';

export function EventsPage() {
  const [params, setParams] = useSearchParams();
  const [offset, setOffset] = useOffsetParam();

  const setFilter = (change: EventListFilter, replace = false) =>
    setParams(
      (current) => {
        const next = new URLSearchParams(current);
        next.delete('offset');
        for (const [name, value] of Object.entries(change)) {
          if (value) {
            next.set(name, value);
          } else {
            next.delete(name);
          }
        }
        return next;
      },
      { replace },
    );

  return (
    <div className="flex flex-col gap-4">
      <PageHeading title="Events">
        <Link to="/admin/events/new" className={buttonClass()}>
          Create event
        </Link>
      </PageHeading>
      <p className="text-small text-ink-muted">
        Events in every status, newest first, with the tickets sold.
      </p>
      <EventsTable
        filter={{ ...readEventListFilter(params), offset }}
        onFilterChange={setFilter}
        onClearFilters={() => setParams({})}
        onOffsetChange={setOffset}
      />
    </div>
  );
}
