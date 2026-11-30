import { Link } from 'react-router';
import { Skeleton } from '@/shared/ui/Skeleton';
import { isMissingEvent, useEvent } from '../api/events';

type EventLookup = Pick<
  ReturnType<typeof useEvent>,
  'data' | 'error' | 'isPending'
>;

export function EventNameLink({
  eventId,
  lookup,
}: {
  eventId: string;
  lookup: EventLookup | undefined;
}) {
  if (!lookup || lookup.isPending) {
    return <Skeleton className="w-32" />;
  }
  const fallback = isMissingEvent(lookup.error)
    ? 'Unknown event'
    : 'Event name unavailable';
  return (
    <Link to={`/events/${eventId}`} className="break-words underline">
      {lookup.data?.name ?? fallback}
    </Link>
  );
}

export function EventName({ eventId }: { eventId: string }) {
  return <EventNameLink eventId={eventId} lookup={useEvent(eventId)} />;
}
