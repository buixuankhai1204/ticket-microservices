import type { ReactNode } from 'react';
import { useParams } from 'react-router';
import {
  isMissingEvent,
  useEvent,
  type TicketEvent,
} from '@/features/events/api/events';
import { ErrorState } from '@/shared/ui/ErrorState';
import { LoadingState } from '@/shared/ui/Skeleton';
import { NotFoundPage } from '../NotFoundPage';

export function EventGate({
  children,
}: {
  children: (event: TicketEvent) => ReactNode;
}) {
  const { eventId = '' } = useParams();
  const { data: event, error, isPending, refetch } = useEvent(eventId);

  if (isPending) {
    return <LoadingState label="Loading the event" />;
  }
  if (!event) {
    return isMissingEvent(error) ? (
      <NotFoundPage />
    ) : (
      <ErrorState error={error} onRetry={() => refetch()} />
    );
  }
  return children(event);
}
