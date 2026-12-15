import { Link } from 'react-router';
import { useCheckInTotals } from '@/features/booking-admin/api/adminBookings';
import { useDashboardEvents } from '@/features/event-admin/api/events';
import { AttentionList } from '@/features/event-admin/components/AttentionList';
import { TopEvents } from '@/features/event-admin/components/TopEvents';
import {
  DASHBOARD_EVENTS,
  dashboardFigures,
  drafts,
  needsAttention,
  topEvents,
} from '@/features/event-admin/model/overview';
import { hasStatus } from '@/shared/api/errors';
import { buttonClass } from '@/shared/ui/Button';
import { ErrorState } from '@/shared/ui/ErrorState';
import { NoAccess } from '@/shared/ui/NoAccess';
import { Notice } from '@/shared/ui/Notice';
import { PageHeading } from '@/shared/ui/PageHeading';
import { LoadingState, Skeleton } from '@/shared/ui/Skeleton';
import { StatCard } from '@/shared/ui/StatCard';

const UNAVAILABLE = 'Unavailable';

function CheckInsValue({
  eventIds,
  waiting,
  unavailable,
  onRetryEvents,
}: {
  eventIds: string[];
  waiting: boolean;
  unavailable: boolean;
  onRetryEvents: () => void;
}) {
  const totals = useCheckInTotals(eventIds);

  if (waiting || totals.pending) {
    return <Skeleton className="h-9 w-12" />;
  }
  if (unavailable) {
    return (
      <span className="flex flex-col items-start gap-1 text-small font-normal">
        Check-ins could not be loaded.
        <button
          type="button"
          onClick={onRetryEvents}
          className="font-medium underline"
        >
          Try again
        </button>
      </span>
    );
  }
  if (totals.forbidden) {
    return (
      <span className="text-small font-normal">
        You have no access to check-ins.
      </span>
    );
  }
  if (totals.failed) {
    return (
      <span className="flex flex-col items-start gap-1 text-small font-normal">
        Check-ins could not be loaded.
        <button
          type="button"
          onClick={totals.refetch}
          className="font-medium underline"
        >
          Try again
        </button>
      </span>
    );
  }
  return totals.checkedIn;
}

export function OverviewPage() {
  const events = useDashboardEvents();

  if (hasStatus(events.error, 403)) {
    return (
      <div className="flex flex-col gap-4">
        <PageHeading title="Overview" />
        <NoAccess />
      </div>
    );
  }

  const list = events.data?.data;
  const figures = list && dashboardFigures(list);
  const top = list ? topEvents(list) : [];
  const total = events.data?.pagination.total ?? 0;

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-4">
        <PageHeading title="Overview">
          <Link to="/admin/events/new" className={buttonClass()}>
            Create event
          </Link>
        </PageHeading>
        <p className="text-small text-ink-muted">
          Sales, check-ins and what needs your attention.
        </p>
      </div>
      {events.error && (
        <ErrorState
          error={events.error}
          message="The overview could not be loaded."
          onRetry={() => void events.refetch()}
        />
      )}
      {total > DASHBOARD_EVENTS && (
        <Notice tone="warning">
          There are {total} events. These figures cover the first{' '}
          {DASHBOARD_EVENTS}.
        </Notice>
      )}
      <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard
          label="Events on sale"
          value={
            figures ? (
              figures.onSale
            ) : events.isPending ? (
              <Skeleton className="h-9 w-12" />
            ) : (
              UNAVAILABLE
            )
          }
        />
        <StatCard
          label="Seats sold"
          value={
            figures ? (
              figures.seatsSold
            ) : events.isPending ? (
              <Skeleton className="h-9 w-12" />
            ) : (
              UNAVAILABLE
            )
          }
        />
        <StatCard
          label="Sell-through"
          value={
            figures ? (
              `${figures.sellThrough}%`
            ) : events.isPending ? (
              <Skeleton className="h-9 w-12" />
            ) : (
              UNAVAILABLE
            )
          }
        />
        <StatCard
          label="Check-ins"
          value={
            <CheckInsValue
              eventIds={top.map(({ id }) => id)}
              waiting={events.isPending}
              unavailable={!list}
              onRetryEvents={() => void events.refetch()}
            />
          }
        />
      </dl>
      <section
        aria-labelledby="attention-heading"
        className="flex flex-col gap-3"
      >
        <h2 id="attention-heading" className="text-title font-semibold">
          Needs attention
        </h2>
        {events.isPending && (
          <LoadingState label="Loading what needs attention" />
        )}
        {list && (
          <AttentionList
            items={needsAttention(list)}
            emptyTitle="Nothing needs attention."
          />
        )}
      </section>
      <section aria-labelledby="top-heading" className="flex flex-col gap-3">
        <h2 id="top-heading" className="text-title font-semibold">
          Top events
        </h2>
        {events.isPending && <LoadingState label="Loading top events" />}
        {list && <TopEvents events={top} />}
      </section>
      <section aria-labelledby="drafts-heading" className="flex flex-col gap-3">
        <h2 id="drafts-heading" className="text-title font-semibold">
          Drafts
        </h2>
        {events.isPending && <LoadingState label="Loading drafts" />}
        {list && <AttentionList items={drafts(list)} emptyTitle="No drafts." />}
      </section>
    </div>
  );
}
