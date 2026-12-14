import { useQueryClient } from '@tanstack/react-query';
import { Link, useParams } from 'react-router';
import { useAdminEvent } from '@/features/event-admin/api/events';
import { AdminStatusBadge } from '@/features/event-admin/components/AdminStatusBadge';
import { LifecycleActions } from '@/features/event-admin/components/LifecycleActions';
import { allowedActions } from '@/features/event-admin/model/actions';
import { eventsKey, isMissingEvent } from '@/features/events/api/events';
import { hasEnded } from '@/features/events/model/ended';
import { hasStatus } from '@/shared/api/errors';
import { formatEventTime } from '@/shared/lib/dates';
import { ErrorState } from '@/shared/ui/ErrorState';
import { NoAccess } from '@/shared/ui/NoAccess';
import { PageHeading } from '@/shared/ui/PageHeading';
import { RefreshError } from '@/shared/ui/RefreshError';
import { LoadingState } from '@/shared/ui/Skeleton';

export function EventDetailPage() {
  const { eventId = '' } = useParams();
  const client = useQueryClient();
  const { data: event, error, refetch } = useAdminEvent(eventId);

  if (hasStatus(error, 403)) {
    return (
      <div className="flex flex-col gap-4">
        <PageHeading title="Event" />
        <NoAccess />
      </div>
    );
  }
  if (isMissingEvent(error)) {
    return (
      <div className="flex flex-col items-start gap-4">
        <PageHeading title="Event not found" />
        <Link to="/admin/events" className="font-medium underline">
          Back to events
        </Link>
      </div>
    );
  }
  if (!event) {
    return error ? (
      <ErrorState error={error} onRetry={() => refetch()} />
    ) : (
      <LoadingState label="Loading the event" />
    );
  }

  const ended = hasEnded(event);

  return (
    <div className="flex flex-col gap-4">
      {error && (
        <RefreshError
          what="The event"
          error={error}
          onRetry={() => refetch()}
        />
      )}
      <PageHeading title={event.name} />
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-slate-600">
        <AdminStatusBadge status={event.status} />
        <span>
          {formatEventTime(event.starts_at)} to {formatEventTime(event.ends_at)}
        </span>
        <span className="break-words">{event.venue}</span>
      </div>
      {ended && <p className="text-sm">This event has ended.</p>}
      <LifecycleActions
        key={event.id}
        eventId={event.id}
        actions={allowedActions(event.status, ended)}
        onChanged={() => {
          void client.invalidateQueries({ queryKey: eventsKey });
        }}
      />
    </div>
  );
}
