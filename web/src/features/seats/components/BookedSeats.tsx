import { TooManyItemsError } from '@/shared/api/fetchAllPages';
import { formatMoney } from '@/shared/lib/money';
import { ErrorState } from '@/shared/ui/ErrorState';
import { LoadingState } from '@/shared/ui/Skeleton';
import { useSeatMap } from '../api/seats';
import { SEAT_CURRENCY } from '@/shared/lib/seatCurrency';

interface BookedSeatsProps {
  eventId: string;
  seatIds: string[];
}

export function BookedSeats({ eventId, seatIds }: BookedSeatsProps) {
  const { data, error, isPending, refetch } = useSeatMap(eventId);

  if (isPending) {
    return <LoadingState label="Loading seat details" />;
  }
  if (!data) {
    return error instanceof TooManyItemsError ? (
      <p className="text-sm">
        {seatIds.length} {seatIds.length === 1 ? 'seat' : 'seats'}. Seat details
        are not available for venues this large yet.
      </p>
    ) : (
      <ErrorState error={error} onRetry={() => refetch()} />
    );
  }

  const seats = data.filter((seat) => seatIds.includes(seat.id));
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
