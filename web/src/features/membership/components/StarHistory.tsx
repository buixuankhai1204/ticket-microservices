import { Link } from 'react-router';
import { formatDateTime } from '@/shared/lib/dates';
import { EmptyState } from '@/shared/ui/EmptyState';
import { ErrorState } from '@/shared/ui/ErrorState';
import { Pagination } from '@/shared/ui/Pagination';
import { RefreshError } from '@/shared/ui/RefreshError';
import { LoadingState } from '@/shared/ui/Skeleton';
import { Table } from '@/shared/ui/Table';
import { useStarTransactions } from '../api/useStarTransactions';
import { kindNames, signedStars } from '../model/labels';

interface StarHistoryProps {
  offset: number;
  onOffsetChange: (offset: number) => void;
}

export function StarHistory({ offset, onOffsetChange }: StarHistoryProps) {
  const { data, error, isPending, refetch } = useStarTransactions(offset);

  if (isPending) {
    return <LoadingState label="Loading your star history" />;
  }
  if (!data) {
    return <ErrorState error={error} onRetry={() => refetch()} />;
  }

  return (
    <section
      aria-labelledby="star-history-heading"
      className="flex max-w-2xl flex-col gap-3"
    >
      <h2 id="star-history-heading" className="text-title font-semibold">
        Star history
      </h2>
      {error && (
        <RefreshError
          what="Your star history"
          error={error}
          onRetry={() => refetch()}
        />
      )}
      {data.pagination.total === 0 ? (
        <EmptyState title="No stars yet">
          Confirm a booking to earn your first star.
        </EmptyState>
      ) : (
        <Table
          label="Star history"
          columns={['Date', 'What happened', 'Stars', 'Booking']}
        >
          {data.data.map((transaction) => (
            <tr key={transaction.id}>
              <td>{formatDateTime(transaction.created_at)}</td>
              <td>{kindNames[transaction.kind]}</td>
              <td className="font-medium">{signedStars(transaction.stars)}</td>
              <td>
                <Link
                  to={`/bookings/${transaction.booking_id}`}
                  className="text-primary underline"
                >
                  View
                </Link>
              </td>
            </tr>
          ))}
        </Table>
      )}
      <Pagination page={data.pagination} onChange={onOffsetChange} />
    </section>
  );
}
