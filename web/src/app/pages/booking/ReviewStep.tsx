import type { Booking } from '@/features/bookings/api/bookings';
import { CancelBooking } from '@/features/bookings/components/CancelBooking';
import { ConfirmBooking } from '@/features/bookings/components/ConfirmBooking';
import { useEvent } from '@/features/events/api/events';
import { EventName } from '@/features/events/components/EventName';
import { BookedSeats } from '@/features/seats/components/BookedSeats';
import { formatMoney } from '@/shared/lib/money';
import { SEAT_CURRENCY } from '@/shared/lib/seatCurrency';
import { formatEventTime } from '@/shared/lib/dates';
import { Button } from '@/shared/ui/Button';
import { StickyBar } from '@/shared/ui/StickyBar';
import { BookingAddOns } from './BookingAddOns';
import { ChangeSeats } from './ChangeSeats';
import { PayStep } from './PayStep';
import { StarDiscount } from './StarDiscount';

interface ReviewStepProps {
  booking: Booking;
  receivedAt: number;
  onBack: () => void;
  onStatusChange: (booking: Booking) => void;
  onReleased: (booking: Booking) => void;
  onCancelled: (booking: Booking) => void;
}

export function ReviewStep({
  booking,
  receivedAt,
  onBack,
  onStatusChange,
  onReleased,
  onCancelled,
}: ReviewStepProps) {
  const { data: event } = useEvent(booking.event_id);

  return (
    <div className="flex max-w-2xl flex-col gap-4">
      <section aria-labelledby="review-heading" className="flex flex-col gap-3">
        <h2 id="review-heading" className="text-title font-semibold">
          Review your order
        </h2>
        <p className="font-semibold">
          <EventName eventId={booking.event_id} />
        </p>
        {event && (
          <p className="text-small text-ink-muted">
            {event.venue}, {formatEventTime(event.starts_at)}
          </p>
        )}
        <BookedSeats eventId={booking.event_id} seatIds={booking.seat_ids} />
      </section>
      <StarDiscount booking={booking} />
      <BookingAddOns
        booking={booking}
        readOnly
        onUnknownOutcome={() => undefined}
      />
      <StickyBar>
        <p className="font-semibold">
          {booking.total_minor == null
            ? 'Seats'
            : `Seats total: ${formatMoney(booking.total_minor, SEAT_CURRENCY)}`}
        </p>
        {booking.payment_required ? (
          <PayStep booking={booking} receivedAt={receivedAt} />
        ) : (
          <ConfirmBooking
            booking={booking}
            receivedAt={receivedAt}
            onStatusChange={onStatusChange}
          />
        )}
      </StickyBar>
      <div className="flex flex-wrap items-start gap-3">
        <Button variant="secondary" onClick={onBack}>
          Back to food and drinks
        </Button>
        <ChangeSeats booking={booking} onReleased={onReleased} />
        <CancelBooking
          booking={booking}
          onCancelled={onCancelled}
          onUnconfirmed={onCancelled}
        />
      </div>
    </div>
  );
}
