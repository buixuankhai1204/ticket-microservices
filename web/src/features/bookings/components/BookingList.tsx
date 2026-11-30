import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { buttonClass } from '@/shared/ui/Button';
import { EmptyState } from '@/shared/ui/EmptyState';
import { ErrorState } from '@/shared/ui/ErrorState';
import { Pagination } from '@/shared/ui/Pagination';
import { RefreshError } from '@/shared/ui/RefreshError';
import { LoadingState } from '@/shared/ui/Skeleton';
import type { Booking } from '../api/bookings';
import { useBookingList } from '../api/useBookingList';

interface BookingListProps {
  offset: number;
  onOffsetChange: (offset: number) => void;
  renderBookings: (bookings: Booking[]) => ReactNode;
}

export function BookingList({
  offset,
  onOffsetChange,
  renderBookings,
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
        renderBookings(data.data)
      )}
      <Pagination page={data.pagination} onChange={onOffsetChange} />
    </div>
  );
}
