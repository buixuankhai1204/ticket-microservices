import type { ReactNode } from 'react';
import { hasStatus } from '@/shared/api/errors';
import { EmptyState } from '@/shared/ui/EmptyState';
import { ErrorState } from '@/shared/ui/ErrorState';
import { LoadingState } from '@/shared/ui/Skeleton';
import type { Booking } from '../api/bookings';
import { useFollowedBooking } from '../api/useFollowedBooking';
import { BookingStatus } from './BookingStatus';

interface FollowedBookingProps {
  bookingId: string;
  onSettled?: (booking: Booking) => void;
  children?: (booking: Booking) => ReactNode;
}

export function FollowedBooking({
  bookingId,
  onSettled,
  children,
}: FollowedBookingProps) {
  const {
    data: booking,
    error,
    isPending,
    stoppedFollowing,
    followAgain,
    refetch,
  } = useFollowedBooking(bookingId, onSettled);

  if (isPending) {
    return <LoadingState label="Loading the booking" />;
  }
  if (!booking) {
    return hasStatus(error, 404) || hasStatus(error, 400) ? (
      <EmptyState title="Booking not found" />
    ) : (
      <ErrorState error={error} onRetry={() => refetch()} />
    );
  }

  return (
    <div className="flex flex-col gap-4">
      {error && <ErrorState error={error} onRetry={() => refetch()} />}
      <BookingStatus
        booking={booking}
        stoppedFollowing={stoppedFollowing}
        onCheckAgain={followAgain}
      />
      {children?.(booking)}
    </div>
  );
}
