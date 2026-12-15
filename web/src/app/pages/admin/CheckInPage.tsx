import { useEffect } from 'react';
import { useSearchParams } from 'react-router';
import { useCheckingEventId } from '@/features/booking-admin/api/checkIn';
import { CheckInScanner } from '@/features/booking-admin/components/CheckInScanner';
import {
  isMissingEvent,
  useAllEvents,
  useEvent,
} from '@/features/events/api/events';
import { formatEventTime } from '@/shared/lib/dates';
import { EmptyState } from '@/shared/ui/EmptyState';
import { ErrorState } from '@/shared/ui/ErrorState';
import { PageHeading } from '@/shared/ui/PageHeading';
import { SelectField } from '@/shared/ui/SelectField';

export function CheckInPage() {
  const [params, setParams] = useSearchParams();
  const chosen = params.get('event') ?? '';
  const checking = useCheckingEventId();
  const eventId = checking ?? chosen;
  const upcoming = useAllEvents(true);
  const listed = (upcoming.data?.events ?? []).toSorted(
    (a, b) => Date.parse(a.starts_at) - Date.parse(b.starts_at),
  );
  const unlisted =
    eventId !== '' &&
    upcoming.data !== undefined &&
    !listed.some((event) => event.id === eventId);
  const other = useEvent(eventId, unlisted);
  const events = unlisted && other.data ? [other.data, ...listed] : listed;
  const missing = unlisted && isMissingEvent(other.error);

  useEffect(() => {
    if (checking && checking !== chosen) {
      setParams({ event: checking }, { replace: true });
    }
  }, [checking, chosen, setParams]);

  return (
    <div className="flex w-full max-w-xl flex-col gap-4">
      <PageHeading title="Check-in" />
      {upcoming.error && (
        <ErrorState error={upcoming.error} onRetry={() => upcoming.refetch()} />
      )}
      <SelectField
        label="Event"
        hint={
          checking
            ? 'Locked while scans are checked.'
            : 'Events that have not ended yet, soonest first.'
        }
        disabled={checking !== undefined}
        value={eventId}
        onChange={(change) =>
          setParams(change.target.value ? { event: change.target.value } : {})
        }
        options={[
          { value: '', label: 'Choose an event' },
          ...events.map((event) => ({
            value: event.id,
            label: `${event.name}, ${formatEventTime(event.starts_at)}`,
          })),
        ]}
      />
      {missing ? (
        <EmptyState title="Event not found" />
      ) : (
        eventId && <CheckInScanner key={eventId} eventId={eventId} />
      )}
    </div>
  );
}
