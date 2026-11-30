import { Link } from 'react-router';
import { Skeleton } from '@/shared/ui/Skeleton';
import { isMissingEvent, useEvent } from '../api/events';

export function EventName({ eventId }: { eventId: string }) {
  const { data: event, error, isPending } = useEvent(eventId);

  if (isPending) {
    return <Skeleton className="w-32" />;
  }
  const fallback = isMissingEvent(error)
    ? 'Unknown event'
    : 'Event name unavailable';
  return (
    <Link to={`/events/${eventId}`} className="break-words underline">
      {event?.name ?? fallback}
    </Link>
  );
}
