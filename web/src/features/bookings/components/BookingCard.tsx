import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { formatDateTime } from '@/shared/lib/dates';
import { buttonClass } from '@/shared/ui/Button';
import { TicketCard } from '@/shared/ui/TicketCard';
import type { Booking } from '../api/bookings';
import { BookingBadge, bookingLooks } from './BookingBadge';

interface BookingCardProps {
  booking: Booking;
  date: ReactNode;
  title: ReactNode;
  venue: string | undefined;
}

export function BookingCard({ booking, date, title, venue }: BookingCardProps) {
  const seats = booking.seat_ids.length;

  return (
    <TicketCard tone={bookingLooks[booking.status].tone}>
      {date}
      <div className="flex min-w-0 flex-1 basis-48 flex-col items-start gap-1">
        <p className="font-semibold">{title}</p>
        {venue && <p className="text-sm break-words">{venue}</p>}
        <p className="text-sm text-slate-600">
          {seats} {seats === 1 ? 'seat' : 'seats'} · Booked{' '}
          {formatDateTime(booking.created_at)}
        </p>
        <BookingBadge status={booking.status} />
        {booking.status === 'held' && booking.hold_expires_at && (
          <p className="text-sm font-medium text-amber-900">
            Confirm by {formatDateTime(booking.hold_expires_at)}
          </p>
        )}
      </div>
      <Link
        to={`/bookings/${booking.id}`}
        aria-label={`View booking of ${formatDateTime(booking.created_at)}`}
        className={buttonClass('secondary')}
      >
        View booking
      </Link>
    </TicketCard>
  );
}
