import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { formatDateTime } from '@/shared/lib/dates';
import { buttonClass } from '@/shared/ui/Button';
import { TicketCard } from '@/shared/ui/TicketCard';
import type { Booking } from '../api/bookings';
import { BookingBadge, bookingLooks } from './BookingBadge';

interface BookingCardProps {
  booking: Booking;
  muted: boolean;
  date: ReactNode;
  title: ReactNode;
  eventName: string | undefined;
  venue: string | undefined;
}

export function BookingCard({
  booking,
  muted,
  date,
  title,
  eventName,
  venue,
}: BookingCardProps) {
  const seats = booking.seat_ids.length;

  return (
    <TicketCard
      tone={bookingLooks[booking.status].tone}
      stub={{
        posterSeed: booking.event_id,
        muted,
        action: (
          <Link
            to={`/bookings/${booking.id}`}
            aria-label={`View ticket for ${eventName ?? 'event'}, booked ${formatDateTime(booking.created_at)}`}
            className={buttonClass(muted ? 'secondary' : 'primary')}
          >
            View ticket
          </Link>
        ),
      }}
    >
      {date}
      <div className="flex min-w-0 flex-1 basis-48 flex-col items-start gap-1">
        <p className="text-body font-semibold">{title}</p>
        {venue && <p className="text-small break-words">{venue}</p>}
        <p className="text-small text-ink-muted">
          {seats} {seats === 1 ? 'seat' : 'seats'} · Booked{' '}
          {formatDateTime(booking.created_at)}
        </p>
        <BookingBadge status={booking.status} />
        {booking.status === 'held' && booking.hold_expires_at && (
          <p className="text-small font-medium text-warning-ink">
            Confirm by {formatDateTime(booking.hold_expires_at)}
          </p>
        )}
      </div>
    </TicketCard>
  );
}
