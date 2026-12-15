import { formatMoney } from '@/shared/lib/money';
import { SEAT_CURRENCY } from '@/shared/lib/seatCurrency';
import { ProgressBar } from '@/shared/ui/ProgressBar';
import { Skeleton } from '@/shared/ui/Skeleton';
import { StatCard } from '@/shared/ui/StatCard';
import { sellThrough } from '../model/overview';
import type { SeatTotals } from '../model/summary';

interface BookingFigures {
  ticket_value_minor: number;
  discount_minor: number;
  net_minor: number;
  confirmed_seats: number;
  checked_in_seats: number;
}

interface Source<T> {
  data: T | undefined;
  pending: boolean;
}

interface EventFiguresProps {
  seats: Source<SeatTotals>;
  bookings: Source<BookingFigures>;
}

const money = (minor: number) => formatMoney(minor, SEAT_CURRENCY);

function missing(pending: boolean) {
  return pending ? <Skeleton className="h-9 w-24" /> : 'Unavailable';
}

function SellThrough({ totals }: { totals: SeatTotals }) {
  return (
    <>
      {sellThrough(totals)}%
      <ProgressBar
        label="Tickets sold"
        value={totals.booked}
        max={totals.capacity}
      />
    </>
  );
}

export function EventFigures({ seats, bookings }: EventFiguresProps) {
  const booking = (text: (data: BookingFigures) => string) =>
    bookings.data ? text(bookings.data) : missing(bookings.pending);

  return (
    <dl className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
      <StatCard
        label="Sold of capacity"
        value={
          seats.data ? (
            <SellThrough totals={seats.data} />
          ) : (
            missing(seats.pending)
          )
        }
      />
      <StatCard
        label="Ticket value"
        value={booking((data) => money(data.ticket_value_minor))}
      />
      <StatCard
        label="Discounts"
        value={booking((data) => money(data.discount_minor))}
      />
      <StatCard
        label="Net value"
        value={booking((data) => money(data.net_minor))}
      />
      <StatCard
        label="Checked in of confirmed seats"
        value={booking(
          (data) => `${data.checked_in_seats} of ${data.confirmed_seats}`,
        )}
      />
    </dl>
  );
}
