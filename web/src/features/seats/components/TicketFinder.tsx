import { useState } from 'react';
import { formatMoney } from '@/shared/lib/money';
import { SEAT_CURRENCY } from '@/shared/lib/seatCurrency';
import { Button } from '@/shared/ui/Button';
import { Notice } from '@/shared/ui/Notice';
import { SelectField } from '@/shared/ui/SelectField';
import type { Seat } from '../api/seats';
import { priceTiers } from '../model/availability';
import { bestAvailable } from '../model/bestAvailable';
import { MAX_SELECTED_SEATS } from '../model/selection';

const PRICE_LIMITS = 8;
const quantities = Array.from({ length: MAX_SELECTED_SEATS }, (_, index) => ({
  value: String(index + 1),
  label: index === 0 ? '1 ticket' : `${index + 1} tickets`,
}));

interface TicketFinderProps {
  seats: Seat[];
  oneSection: boolean;
  maxPriceMinor: number | undefined;
  onMaxPriceChange: (maxPriceMinor: number | undefined) => void;
  onFound: (seatIds: string[]) => void;
}

export function TicketFinder({
  seats,
  oneSection,
  maxPriceMinor,
  onMaxPriceChange,
  onFound,
}: TicketFinderProps) {
  const [quantity, setQuantity] = useState(2);
  const [missed, setMissed] = useState(false);
  const prices = priceTiers(
    seats.map((seat) => seat.price_minor),
    PRICE_LIMITS,
  ).map((tier) => tier.toMinor);
  const limits =
    maxPriceMinor === undefined || prices.includes(maxPriceMinor)
      ? prices
      : [...prices, maxPriceMinor].sort((a, b) => a - b);

  return (
    <section
      aria-labelledby="finder-heading"
      className="flex flex-col gap-3 rounded-card border border-line bg-surface p-4"
    >
      <h3 id="finder-heading" className="font-semibold">
        Find seats together
      </h3>
      <div className="grid grid-cols-2 gap-3">
        <SelectField
          label="Quantity"
          value={String(quantity)}
          onChange={(change) => {
            setQuantity(Number(change.target.value));
            setMissed(false);
          }}
          options={quantities}
        />
        {limits.length > 1 && (
          <SelectField
            label="Price limit"
            value={maxPriceMinor === undefined ? '' : String(maxPriceMinor)}
            onChange={(change) => {
              const { value } = change.target;
              onMaxPriceChange(value === '' ? undefined : Number(value));
              setMissed(false);
            }}
            options={[
              { value: '', label: 'Any price' },
              ...limits.map((limit) => ({
                value: String(limit),
                label: `Up to ${formatMoney(limit, SEAT_CURRENCY)}`,
              })),
            ]}
          />
        )}
      </div>
      <Button
        variant="secondary"
        onClick={() => {
          const found = bestAvailable(seats, { quantity, maxPriceMinor });
          setMissed(!found);
          if (found) {
            onFound(found.map((seat) => seat.id));
          }
        }}
      >
        Pick best available
      </Button>
      <p className="text-caption text-ink-muted">
        Replaces your selection with the cheapest seats side by side
        {oneSection ? ' in the section on screen' : ''}.
      </p>
      {missed && (
        <Notice tone="warning">
          No {quantity} seats side by side were found. Try fewer tickets or
          another price limit.
        </Notice>
      )}
    </section>
  );
}
