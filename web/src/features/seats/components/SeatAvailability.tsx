import { formatMoney } from '@/shared/lib/money';
import { SEAT_CURRENCY } from '@/shared/lib/seatCurrency';
import { useSections } from '../api/seats';
import { summarise } from '../model/availability';

export function SeatAvailability({ eventId }: { eventId: string }) {
  const { data } = useSections(eventId, true);
  if (!data || data.length === 0) {
    return null;
  }
  const { available, total, fromMinor } = summarise(data);

  return (
    <p className="flex flex-wrap items-baseline gap-x-3 gap-y-1 rounded-card border border-line bg-surface px-4 py-3">
      {fromMinor === undefined ? (
        <strong>Sold out</strong>
      ) : (
        <>
          <strong className="text-title">
            Seat prices from {formatMoney(fromMinor, SEAT_CURRENCY)}
          </strong>
          <span className="text-small text-ink-muted">
            {available.toLocaleString()} of {total.toLocaleString()} seats
            available
          </span>
        </>
      )}
    </p>
  );
}
