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
  onStatusChange?: (booking: Booking) => void;
  renderHeader?: (booking: Booking) => ReactNode;
  renderHeld?: (booking: Booking, receivedAt: number) => ReactNode;
  children?: (booking: Booking, receivedAt: number) => ReactNode;
}

export function FollowedBooking({
  bookingId,
  onStatusChange,
  renderHeader,
  renderHeld,
  children,
}: FollowedBookingProps) {
  const {
    data: booking,
    dataUpdatedAt,
    error,
    isPending,
    stoppedFollowing,
    followAgain,
    refetch,
  } = useFollowedBooking(bookingId, onStatusChange);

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
      {renderHeader?.(booking)}
      {error && <ErrorState error={error} onRetry={() => refetch()} />}
      <BookingStatus
        booking={booking}
        receivedAt={dataUpdatedAt}
        onStatusChange={onStatusChange}
        renderHeld={renderHeld}
        stoppedFollowing={stoppedFollowing}
        onCheckAgain={followAgain}
      />
      {children?.(booking, dataUpdatedAt)}
    </div>
  );
}
