import type { ReactNode } from 'react';
import { formatMoney } from '@/shared/lib/money';
import { Button } from '@/shared/ui/Button';
import { Notice } from '@/shared/ui/Notice';
import type { Seat } from '../api/seats';
import { SEAT_CURRENCY } from '@/shared/lib/seatCurrency';
import { MAX_SELECTED_SEATS } from '../model/selection';
import type { SeatSelection } from '../model/useSeatSelection';

const seatName = (seat: Seat) =>
  `${seat.section}, row ${seat.row}, seat ${seat.number}`;

interface SelectionSummaryProps {
  selection: SeatSelection;
  action?: ReactNode;
}

export function SelectionSummary({ selection, action }: SelectionSummaryProps) {
  const { selectedSeats, lostSeats, full, toggle } = selection;
  const total = selectedSeats.reduce((sum, seat) => sum + seat.price_minor, 0);

  return (
    <section
      aria-labelledby="selection-heading"
      className="flex flex-col gap-3 rounded-lg border border-slate-200 bg-white p-4"
    >
      <h3 id="selection-heading" className="font-semibold">
        Your selection
      </h3>
      {lostSeats.length > 0 && (
        <Notice tone="warning">
          No longer available and removed from your selection:{' '}
          {lostSeats.map(seatName).join('; ')}.
        </Notice>
      )}
      {full && (
        <Notice tone="warning">
          You can select up to {MAX_SELECTED_SEATS} seats.
        </Notice>
      )}
      {selectedSeats.length === 0 ? (
        <p className="text-sm text-slate-600">Choose seats on the map.</p>
      ) : (
        <>
          <ul className="divide-y divide-slate-200 text-sm">
            {selectedSeats.map((seat) => (
              <li
                key={seat.id}
                className="flex flex-wrap items-center justify-between gap-2 py-1"
              >
                <span>{seatName(seat)}</span>
                <span className="flex items-center gap-2">
                  {formatMoney(seat.price_minor, SEAT_CURRENCY)}
                  <Button
                    variant="ghost"
                    aria-label={`Remove ${seatName(seat)}`}
                    onClick={() => toggle(seat.id)}
                  >
                    Remove
                  </Button>
                </span>
              </li>
            ))}
          </ul>
          <p className="font-semibold">
            Total for {selectedSeats.length}{' '}
            {selectedSeats.length === 1 ? 'seat' : 'seats'}:{' '}
            {formatMoney(total, SEAT_CURRENCY)}
          </p>
          {action}
        </>
      )}
    </section>
  );
}
