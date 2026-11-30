import { formatMoney } from '@/shared/lib/money';
import { SEAT_CURRENCY } from '@/shared/lib/seatCurrency';
import { ErrorState } from '@/shared/ui/ErrorState';
import { LoadingState } from '@/shared/ui/Skeleton';
import { useSeatsByIds } from '../api/seats';
import { compareSeats } from '../model/layout';

interface BookedSeatsProps {
  eventId: string;
  seatIds: string[];
}

export function BookedSeats({ eventId, seatIds }: BookedSeatsProps) {
  const { data, error, isPending, refetch } = useSeatsByIds(eventId, seatIds);

  if (isPending) {
    return <LoadingState label="Loading seat details" />;
  }
  if (!data) {
    return <ErrorState error={error} onRetry={() => refetch()} />;
  }

  const seats = data.toSorted(compareSeats);
  const total = seats.reduce((sum, seat) => sum + seat.price_minor, 0);

  return (
    <div className="flex flex-col gap-1 text-sm">
      <ul className="divide-y divide-slate-200">
        {seats.map((seat) => (
          <li key={seat.id} className="flex justify-between gap-2 py-1">
            <span>
              {seat.section}, row {seat.row}, seat {seat.number}
            </span>
            <span>{formatMoney(seat.price_minor, SEAT_CURRENCY)}</span>
          </li>
        ))}
      </ul>
      <p className="font-semibold">
        Total: {formatMoney(total, SEAT_CURRENCY)}
      </p>
    </div>
  );
}
