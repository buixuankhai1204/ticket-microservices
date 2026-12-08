import { useState } from 'react';
import { useBookingOrders } from '@/features/addons/api/orders';
import { BookingOrder } from '@/features/addons/components/BookingOrder';
import { OrderComposer } from '@/features/addons/components/OrderComposer';
import type { Booking } from '@/features/bookings/api/bookings';
import { ErrorState } from '@/shared/ui/ErrorState';
import { Notice } from '@/shared/ui/Notice';
import { RefreshError } from '@/shared/ui/RefreshError';
import { LoadingState } from '@/shared/ui/Skeleton';

interface BookingAddOnsProps {
  booking: Booking;
  onUnknownOutcome: () => void;
}

export function BookingAddOns({
  booking,
  onUnknownOutcome,
}: BookingAddOnsProps) {
  const cancelled = booking.status === 'cancelled';
  const orderable =
    booking.status === 'held' || booking.status === 'confirmed'
      ? booking.status
      : null;
  const { data, error, isPending, refetch } = useBookingOrders(
    booking.id,
    cancelled,
  );
  const [refusal, setRefusal] = useState<string>();
  const placed = data?.data.find((order) => order.status === 'placed');
  const shown = placed ?? data?.data[0];

  if (cancelled && !shown && !error) {
    return null;
  }

  return (
    <section aria-labelledby="addons-heading" className="flex flex-col gap-3">
      <h2 id="addons-heading" className="text-xl font-semibold">
        {placed || cancelled
          ? 'Your food and drinks'
          : 'Add food, drinks and more'}
      </h2>
      {isPending && <LoadingState label="Loading your food and drinks" />}
      {error &&
        (data ? (
          <RefreshError
            what="Your food and drinks"
            error={error}
            onRetry={() => refetch()}
          />
        ) : (
          <ErrorState error={error} onRetry={() => refetch()} />
        ))}
      {refusal && placed && <Notice tone="warning">{refusal}</Notice>}
      {shown && <BookingOrder key={shown.id} order={shown} />}
      {orderable && data && !placed && (
        <OrderComposer
          bookingId={booking.id}
          eventId={booking.event_id}
          bookingStatus={orderable}
          onOrdered={() => setRefusal(undefined)}
          onAlreadyOrdered={setRefusal}
          onUnknownOutcome={onUnknownOutcome}
        />
      )}
    </section>
  );
}
