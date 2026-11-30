import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { formatDateTime } from '@/shared/lib/dates';
import { buttonClass } from '@/shared/ui/Button';
import { EmptyState } from '@/shared/ui/EmptyState';
import { ErrorState } from '@/shared/ui/ErrorState';
import { Pagination } from '@/shared/ui/Pagination';
import { RefreshError } from '@/shared/ui/RefreshError';
import { LoadingState } from '@/shared/ui/Skeleton';
import { Table } from '@/shared/ui/Table';
import { useBookingList } from '../api/useBookingList';
import { BookingBadge } from './BookingBadge';

interface BookingListProps {
  offset: number;
  onOffsetChange: (offset: number) => void;
  renderEventName: (eventId: string) => ReactNode;
}

export function BookingList({
  offset,
  onOffsetChange,
  renderEventName,
}: BookingListProps) {
  const { data, error, isPending, refetch } = useBookingList(offset);

  if (isPending) {
    return <LoadingState label="Loading your bookings" />;
  }
  if (!data) {
    return <ErrorState error={error} onRetry={() => refetch()} />;
  }

  return (
    <div className="flex flex-col gap-4">
      {error && (
        <RefreshError
          what="Your bookings"
          error={error}
          onRetry={() => refetch()}
        />
      )}
      {data.pagination.total === 0 ? (
        <EmptyState title="You have no bookings yet">
          <Link to="/" className={buttonClass()}>
            Browse events
          </Link>
        </EmptyState>
      ) : (
        <Table
          label="Your bookings"
          columns={['Event', 'Status', 'Booked', 'Seats', 'Details']}
        >
          {data.data.map((booking) => (
            <tr key={booking.id}>
              <td className="min-w-32">{renderEventName(booking.event_id)}</td>
              <td>
                <BookingBadge status={booking.status} />
              </td>
              <td className="whitespace-nowrap">
                {formatDateTime(booking.created_at)}
              </td>
              <td>{booking.seat_ids.length}</td>
              <td>
                <Link
                  to={`/bookings/${booking.id}`}
                  aria-label={`View booking of ${formatDateTime(booking.created_at)}`}
                  className="font-medium underline"
                >
                  View
                </Link>
              </td>
            </tr>
          ))}
        </Table>
      )}
      <Pagination page={data.pagination} onChange={onOffsetChange} />
    </div>
  );
}
