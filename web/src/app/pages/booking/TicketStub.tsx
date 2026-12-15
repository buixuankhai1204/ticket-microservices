import type { Booking } from '@/features/bookings/api/bookings';
import { BookingBadge } from '@/features/bookings/components/BookingBadge';
import { useEvent } from '@/features/events/api/events';
import { CalendarButton } from '@/features/events/components/CalendarButton';
import { EventName } from '@/features/events/components/EventName';
import { hasEnded } from '@/features/events/model/ended';
import { BookedSeats } from '@/features/seats/components/BookedSeats';
import { formatDateTime, formatEventTime } from '@/shared/lib/dates';
import { Button } from '@/shared/ui/Button';
import { DateBlock } from '@/shared/ui/DateBlock';
import { PosterArt } from '@/shared/ui/PosterArt';

export function TicketStub({ booking }: { booking: Booking }) {
  const { data: event } = useEvent(booking.event_id);

  return (
    <section
      data-print-area
      aria-label="Ticket"
      className="max-w-2xl overflow-hidden rounded-panel border border-line-strong bg-surface shadow-raised"
    >
      <PosterArt seed={booking.event_id} className="h-3" />
      <div className="flex gap-4 p-4">
        {event && <DateBlock iso={event.starts_at} />}
        <div className="flex min-w-0 flex-col gap-1">
          <p className="text-title font-bold">
            <EventName eventId={booking.event_id} />
          </p>
          {event && (
            <>
              <p className="text-small break-words">{event.venue}</p>
              <p className="text-small text-ink-muted">
                {formatEventTime(event.starts_at)}
              </p>
            </>
          )}
        </div>
      </div>
      <div className="flex flex-col gap-3 border-t-2 border-dashed border-line-strong p-4">
        <dl className="grid grid-cols-[max-content_1fr] gap-x-6 gap-y-1 text-small">
          <dt className="font-semibold">Status</dt>
          <dd>
            <BookingBadge status={booking.status} />
          </dd>
          <dt className="font-semibold">Booked</dt>
          <dd>{formatDateTime(booking.created_at)}</dd>
          <dt className="font-semibold">Reference</dt>
          <dd className="font-mono break-all">{booking.id}</dd>
        </dl>
        <h2 className="font-semibold">Seats</h2>
        <BookedSeats eventId={booking.event_id} seatIds={booking.seat_ids} />
        {booking.status === 'confirmed' && (
          <div className="flex flex-wrap gap-2">
            {event && !hasEnded(event) && (
              <CalendarButton event={event} variant="secondary" />
            )}
            <Button variant="secondary" onClick={() => window.print()}>
              Print ticket
            </Button>
          </div>
        )}
      </div>
    </section>
  );
}
