import type { ReactNode } from 'react';
import { formatMoney } from '@/shared/lib/money';
import { Button } from '@/shared/ui/Button';
import { ErrorState } from '@/shared/ui/ErrorState';
import { Notice } from '@/shared/ui/Notice';
import { LoadingState } from '@/shared/ui/Skeleton';
import { StickyBar } from '@/shared/ui/StickyBar';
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
  const { selectedSeats, selectedIds, lostSeats, full, toggle } = selection;
  const loading = selectedSeats.length < selectedIds.size;
  const total = selectedSeats.reduce((sum, seat) => sum + seat.price_minor, 0);

  return (
    <section
      aria-labelledby="selection-heading"
      className="flex flex-col gap-3 rounded-card border border-line bg-surface p-4"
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
      {selectedIds.size === 0 ? (
        <p className="text-small text-ink-muted">Choose seats on the map.</p>
      ) : loading ? (
        selection.error ? (
          <ErrorState error={selection.error} onRetry={selection.retry} />
        ) : (
          <LoadingState label="Loading your selected seats" />
        )
      ) : (
        <>
          <StickyBar kind="seats">
            <ul className="w-full divide-y divide-line text-small max-lg:max-h-28 max-lg:overflow-y-auto">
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
          </StickyBar>
        </>
      )}
    </section>
  );
}
