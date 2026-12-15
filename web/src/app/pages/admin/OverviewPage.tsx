import { Link } from 'react-router';
import {
  MAX_UPCOMING_EVENTS,
  useAdminEvents,
  useUpcomingAdminEvents,
} from '@/features/event-admin/api/events';
import { AdminStatusBadge } from '@/features/event-admin/components/AdminStatusBadge';
import type { AdminEvent } from '@/features/event-admin/model/event';
import {
  EVENT_STATUS_LABELS,
  EVENT_STATUSES,
} from '@/features/event-admin/model/filters';
import {
  sellThrough,
  startingSoon,
} from '@/features/event-admin/model/overview';
import { hasStatus } from '@/shared/api/errors';
import { formatEventTime } from '@/shared/lib/dates';
import { buttonClass } from '@/shared/ui/Button';
import { EmptyState } from '@/shared/ui/EmptyState';
import { ErrorState } from '@/shared/ui/ErrorState';
import { NoAccess } from '@/shared/ui/NoAccess';
import { Notice } from '@/shared/ui/Notice';
import { PageHeading } from '@/shared/ui/PageHeading';
import { ProgressBar } from '@/shared/ui/ProgressBar';
import { RefreshError } from '@/shared/ui/RefreshError';
import { LoadingState, Skeleton } from '@/shared/ui/Skeleton';
import { StatCard } from '@/shared/ui/StatCard';
import { Table } from '@/shared/ui/Table';

function EventLink({ event }: { event: AdminEvent }) {
  return (
    <Link
      to={`/admin/events/${event.id}`}
      className="font-medium break-words underline"
    >
      {event.name}
    </Link>
  );
}

function SoonTable({ events }: { events: AdminEvent[] }) {
  if (events.length === 0) {
    return <EmptyState title="No events in the next 7 days." />;
  }
  return (
    <Table label="Next 7 days" columns={['Event', 'Status', 'Starts', 'Sold']}>
      {events.map((event) => (
        <tr key={event.id}>
          <td className="min-w-32">
            <EventLink event={event} />
          </td>
          <td>
            <AdminStatusBadge status={event.status} />
          </td>
          <td>{formatEventTime(event.starts_at)}</td>
          <td className="tabular-nums">
            <ProgressBar
              label={`Tickets sold for ${event.name}`}
              value={event.seats.booked}
              max={event.seats.capacity}
            />
            <span className="text-xs text-slate-600">
              {sellThrough(event.seats)}% sold
            </span>
          </td>
        </tr>
      ))}
    </Table>
  );
}

export function OverviewPage() {
  const lists = {
    on_sale: useAdminEvents({ status: 'on_sale', offset: 0 }),
    paused: useAdminEvents({ status: 'paused', offset: 0 }),
    draft: useAdminEvents({ status: 'draft', offset: 0 }),
    cancelled: useAdminEvents({ status: 'cancelled', offset: 0 }),
  };
  const upcoming = useUpcomingAdminEvents();

  const statusQueries = Object.values(lists);
  const failed = statusQueries.filter((query) => query.error);

  if (
    [...statusQueries, upcoming].some((query) => hasStatus(query.error, 403))
  ) {
    return (
      <div className="flex flex-col gap-4">
        <PageHeading title="Overview" />
        <NoAccess />
      </div>
    );
  }

  const waiting = [lists.draft, lists.paused];
  const waitingEvents = waiting.flatMap(({ data }) => data?.data ?? []);

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-4">
        <PageHeading title="Overview">
          <Link to="/admin/events/new" className={buttonClass()}>
            Create event
          </Link>
        </PageHeading>
        <p className="text-sm text-slate-600">
          Events by status, what starts soon and what is waiting for you.
        </p>
      </div>
      {failed[0] && (
        <ErrorState
          error={failed[0].error}
          message="Parts of the overview could not be loaded."
          onRetry={() => failed.forEach((query) => void query.refetch())}
        />
      )}
      <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {EVENT_STATUSES.map((status) => {
          const { data, isPending } = lists[status];
          return (
            <StatCard
              key={status}
              label={
                <Link
                  to={`/admin/events?status=${status}`}
                  className="underline"
                >
                  {EVENT_STATUS_LABELS[status]}
                </Link>
              }
              value={
                isPending ? (
                  <Skeleton className="h-9 w-12" />
                ) : (
                  (data?.pagination.total ?? 'Unavailable')
                )
              }
            />
          );
        })}
      </dl>
      <section aria-labelledby="soon-heading" className="flex flex-col gap-3">
        <h2 id="soon-heading" className="text-lg font-semibold">
          Next 7 days
        </h2>
        {upcoming.isPending && <LoadingState label="Loading the next 7 days" />}
        {upcoming.error && !upcoming.data && (
          <ErrorState
            error={upcoming.error}
            message="The next 7 days could not be loaded."
            onRetry={() => void upcoming.refetch()}
          />
        )}
        {upcoming.error && upcoming.data && (
          <RefreshError
            what="The next 7 days"
            error={upcoming.error}
            onRetry={() => void upcoming.refetch()}
          />
        )}
        {upcoming.data && upcoming.data.total > MAX_UPCOMING_EVENTS && (
          <Notice tone="warning">
            Only the first {MAX_UPCOMING_EVENTS} of {upcoming.data.total}{' '}
            upcoming events were read, so this list may be incomplete.
          </Notice>
        )}
        {upcoming.data && (
          <SoonTable events={startingSoon(upcoming.data.events)} />
        )}
      </section>
      <section
        aria-labelledby="attention-heading"
        className="flex flex-col gap-3"
      >
        <h2 id="attention-heading" className="text-lg font-semibold">
          Needs attention
        </h2>
        {waiting.some((query) => query.isPending) && (
          <LoadingState label="Loading drafts and paused events" />
        )}
        {waiting.every((query) => query.data) && waitingEvents.length === 0 && (
          <EmptyState title="No drafts or paused events." />
        )}
        {waitingEvents.length > 0 && (
          <ul className="divide-y divide-slate-200 rounded-lg border border-slate-200 bg-white">
            {waitingEvents.map((event) => (
              <li
                key={event.id}
                className="flex flex-wrap items-center gap-3 px-3 py-2 text-sm"
              >
                <AdminStatusBadge status={event.status} />
                <EventLink event={event} />
                <span className="text-slate-600">
                  {formatEventTime(event.starts_at)}
                </span>
              </li>
            ))}
          </ul>
        )}
        {(['draft', 'paused'] as const).map((status) => {
          const page = lists[status].data?.pagination;
          return (
            page?.has_more && (
              <Link
                key={status}
                to={`/admin/events?status=${status}`}
                className="text-sm font-medium underline"
              >
                View all {page.total}{' '}
                {EVENT_STATUS_LABELS[status].toLowerCase()} events
              </Link>
            )
          );
        })}
      </section>
    </div>
  );
}
