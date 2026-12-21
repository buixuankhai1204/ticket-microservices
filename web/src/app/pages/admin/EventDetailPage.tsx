import { useQueryClient } from '@tanstack/react-query';
import { Link, useParams, useSearchParams } from 'react-router';
import {
  adminBookingsKey,
  useBookingSummary,
} from '@/features/booking-admin/api/adminBookings';
import { useAdminEvent } from '@/features/event-admin/api/events';
import { AdminStatusBadge } from '@/features/event-admin/components/AdminStatusBadge';
import { CancelEventDialog } from '@/features/event-admin/components/CancelEventDialog';
import { EventDetailsForm } from '@/features/event-admin/components/EventDetailsForm';
import { EventHistory } from '@/features/event-admin/components/EventHistory';
import { LifecycleActions } from '@/features/event-admin/components/LifecycleActions';
import {
  allowedActions,
  canCancel,
} from '@/features/event-admin/model/actions';
import { eventsKey, isMissingEvent } from '@/features/events/api/events';
import { hasEnded } from '@/features/events/model/ended';
import { hasStatus } from '@/shared/api/errors';
import { formatEventTime } from '@/shared/lib/dates';
import { ErrorState } from '@/shared/ui/ErrorState';
import { NoAccess } from '@/shared/ui/NoAccess';
import { Notice } from '@/shared/ui/Notice';
import { PageHeading } from '@/shared/ui/PageHeading';
import { RefreshError } from '@/shared/ui/RefreshError';
import { LoadingState } from '@/shared/ui/Skeleton';
import { Tabs } from '@/shared/ui/Tabs';
import { EventBookings } from './EventBookings';
import { EventOverview } from './EventOverview';

export function EventDetailPage() {
  const { eventId = '' } = useParams();
  const client = useQueryClient();
  const [params, setParams] = useSearchParams();
  const { data: event, error, refetch } = useAdminEvent(eventId);
  const cancelled = event?.status === 'cancelled';
  const bookings = useBookingSummary(event?.id, { draining: cancelled });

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
    return (
      <div className="flex flex-col gap-4">
        <PageHeading title="Event" />
        {error ? (
          <ErrorState error={error} onRetry={() => refetch()} />
        ) : (
          <LoadingState label="Loading the event" />
        )}
      </div>
    );
  }

  const ended = hasEnded(event);
  const refreshPublicEvents = () => {
    void client.invalidateQueries({ queryKey: eventsKey });
  };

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
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-small text-ink-muted">
        <AdminStatusBadge status={event.status} />
        <span>
          {formatEventTime(event.starts_at)} to {formatEventTime(event.ends_at)}
        </span>
        <span className="break-words">{event.venue}</span>
      </div>
      {ended && <p className="text-small">This event has ended.</p>}
      {cancelled && !!bookings.data?.open_bookings && (
        <Notice tone="warning">
          Cancelling bookings: {bookings.data.open_bookings} left
        </Notice>
      )}
      <div className="flex flex-wrap items-start gap-2">
        <LifecycleActions
          key={event.id}
          eventId={event.id}
          actions={allowedActions(event.status, ended)}
          onChanged={refreshPublicEvents}
        />
        <CancelEventDialog
          key={`cancel-${event.id}`}
          eventId={event.id}
          eventName={event.name}
          allowed={canCancel(event.status, ended)}
          bookings={{
            data: bookings.data?.by_status,
            pending: bookings.isPending,
          }}
          onAsk={() => void bookings.refetch()}
          onChanged={() => {
            refreshPublicEvents();
            void client.invalidateQueries({ queryKey: adminBookingsKey });
          }}
        />
      </div>
      <Tabs
        key={`tabs-${event.id}`}
        label="Event sections"
        value={params.get('tab') ?? ''}
        onChange={(tab) => setParams({ tab })}
        tabs={[
          {
            value: 'overview',
            label: 'Overview',
            content: <EventOverview eventId={event.id} />,
          },
          {
            value: 'bookings',
            label: 'Bookings',
            content: <EventBookings eventId={event.id} />,
          },
          {
            value: 'details',
            label: 'Details',
            content: (
              <EventDetailsForm
                event={event}
                ended={ended}
                onChanged={refreshPublicEvents}
              />
            ),
          },
          {
            value: 'history',
            label: 'History',
            content: <EventHistory eventId={event.id} />,
          },
        ]}
      />
    </div>
  );
}
