import { useSearchParams } from 'react-router';
import { EventList } from '@/features/events/components/EventList';
import { useOffsetParam } from '@/shared/lib/useOffsetParam';
import { PageHeading } from '@/shared/ui/PageHeading';

export function EventsPage() {
  const [params, setParams] = useSearchParams();
  const [offset, setOffset] = useOffsetParam();
  const upcoming = params.get('upcoming') === 'true';

  return (
    <div className="flex flex-col gap-4">
      <PageHeading title="Events">
        <label className="flex min-h-10 items-center gap-2 text-sm">
          <input
            type="checkbox"
            className="size-4 accent-indigo-700"
            checked={upcoming}
            onChange={(change) =>
              setParams(change.target.checked ? { upcoming: 'true' } : {})
            }
          />
          Upcoming only
        </label>
      </PageHeading>
      <EventList
        upcoming={upcoming}
        offset={offset}
        onOffsetChange={setOffset}
      />
    </div>
  );
}
