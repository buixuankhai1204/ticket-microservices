import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { formatDateTime } from '@/shared/lib/dates';
import { buttonClass } from '@/shared/ui/Button';
import { cn } from '@/shared/ui/cn';
import { PosterArt } from '@/shared/ui/PosterArt';
import type { Booking } from '../api/bookings';
import { BookingBadge } from './BookingBadge';

interface BookingCardProps {
  booking: Booking;
  muted: boolean;
  date: ReactNode;
  title: ReactNode;
  venue: string | undefined;
}

export function BookingCard({
  booking,
  muted,
  date,
  title,
  venue,
}: BookingCardProps) {
  const seats = booking.seat_ids.length;

  return (
    <li
      className={cn(
        'flex flex-col overflow-hidden rounded-card border sm:flex-row',
        muted
          ? 'border-line bg-surface-muted text-ink-muted'
          : 'border-line-strong bg-surface text-ink shadow-raised',
      )}
    >
      <PosterArt
        seed={booking.event_id}
        className={cn('h-2 shrink-0 sm:h-auto sm:w-2', muted && 'opacity-60')}
      />
      <div className="flex min-w-0 flex-1 flex-wrap gap-x-4 gap-y-3 p-4">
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
      </div>
      <div className="flex items-center justify-center border-t-2 border-dashed border-line-strong p-4 sm:border-t-0 sm:border-l-2">
        <Link
          to={`/bookings/${booking.id}`}
          aria-label={`View ticket of ${formatDateTime(booking.created_at)}`}
          className={buttonClass(muted ? 'secondary' : 'primary')}
        >
          View ticket
        </Link>
      </div>
    </li>
  );
}
