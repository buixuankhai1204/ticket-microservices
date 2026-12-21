import { hasStatus } from '@/shared/api/errors';
import { formatEventTime } from '@/shared/lib/dates';
import { useOffsetParam } from '@/shared/lib/useOffsetParam';
import { EmptyState } from '@/shared/ui/EmptyState';
import { ErrorState } from '@/shared/ui/ErrorState';
import { NoAccess } from '@/shared/ui/NoAccess';
import { Pagination } from '@/shared/ui/Pagination';
import { RefreshError } from '@/shared/ui/RefreshError';
import { LoadingState } from '@/shared/ui/Skeleton';
import { useEventHistory } from '../api/events';
import { EVENT_STATUS_LABELS } from '../model/filters';
import {
  CHANGE_LABELS,
  changedFieldNames,
  type EventChange,
} from '../model/history';

function Change({ change }: { change: EventChange }) {
  const { from_status: from, to_status: to } = change;

  return (
    <li className="flex flex-col gap-1 border-l-2 border-line-strong py-1 pl-4 text-small">
      <p className="font-semibold">{CHANGE_LABELS[change.action]}</p>
      <p className="break-words text-ink-muted">
        <time dateTime={change.occurred_at}>
          {formatEventTime(change.occurred_at)}
        </time>{' '}
        by admin <span className="break-all">{change.actor_id}</span>
      </p>
      {to && (
        <p>
          Status:{' '}
          {from
            ? `${EVENT_STATUS_LABELS[from]} to ${EVENT_STATUS_LABELS[to]}`
            : EVENT_STATUS_LABELS[to]}
        </p>
      )}
      {change.changed_fields.length > 0 && (
        <p>Changed: {changedFieldNames(change.changed_fields)}</p>
      )}
      {change.reason && <p className="break-words">Reason: {change.reason}</p>}
    </li>
  );
}

export function EventHistory({ eventId }: { eventId: string }) {
  const [offset, setOffset] = useOffsetParam('history_offset');
  const { data, error, refetch } = useEventHistory(eventId, offset);

  if (hasStatus(error, 403)) {
    return <NoAccess />;
  }
  if (!data) {
    return error ? (
      <ErrorState error={error} onRetry={() => refetch()} />
    ) : (
      <LoadingState label="Loading the history" />
    );
  }

  return (
    <div className="flex flex-col gap-4">
      {error && (
        <RefreshError
          what="The history"
          error={error}
          onRetry={() => refetch()}
        />
      )}
      {data.pagination.total === 0 ? (
        <EmptyState title="No changes recorded." />
      ) : (
        <ol aria-label="History" className="flex flex-col gap-3">
          {data.data.map((change) => (
            <Change key={change.id} change={change} />
          ))}
        </ol>
      )}
      <Pagination page={data.pagination} onChange={setOffset} />
    </div>
  );
}
