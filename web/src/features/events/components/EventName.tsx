import { Link } from 'react-router';
import { Skeleton } from '@/shared/ui/Skeleton';
import { useEvent } from '../api/events';

export function EventName({ eventId }: { eventId: string }) {
  const { data: event, isPending } = useEvent(eventId);

  if (isPending) {
    return <Skeleton className="w-32" />;
  }
  return (
    <Link to={`/events/${eventId}`} className="break-words underline">
      {event?.name ?? 'Unknown event'}
    </Link>
  );
}
