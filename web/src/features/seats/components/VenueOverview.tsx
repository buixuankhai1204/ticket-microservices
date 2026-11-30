import { formatMoney } from '@/shared/lib/money';
import { SEAT_CURRENCY } from '@/shared/lib/seatCurrency';
import { cn } from '@/shared/ui/cn';
import type { Section } from '../api/seats';
import { priceTiers, type PriceTier } from '../model/availability';

const tierLooks = [
  'border-sky-700 bg-sky-100',
  'border-indigo-700 bg-indigo-200',
  'border-fuchsia-800 bg-fuchsia-200',
  'border-rose-800 bg-rose-200',
];

const soldOutLook =
  'cursor-not-allowed border-dashed border-slate-400 bg-[repeating-linear-gradient(45deg,var(--color-slate-200)_0_6px,var(--color-slate-100)_6px_12px)] text-slate-600';

const money = (minor: number) => formatMoney(minor, SEAT_CURRENCY);

function range({ fromMinor, toMinor }: PriceTier): string {
  return fromMinor === toMinor
    ? money(fromMinor)
    : `${money(fromMinor)} to ${money(toMinor)}`;
}

interface VenueOverviewProps {
  sections: Section[];
  chosen: string | undefined;
  onChoose: (name: string) => void;
}

export function VenueOverview({
  sections,
  chosen,
  onChoose,
}: VenueOverviewProps) {
  const tiers = priceTiers(sections.map((each) => each.min_price_minor));
  const tierOf = (price: number) =>
    tiers.findIndex((tier) => price <= tier.toMinor);

  return (
    <section
      aria-label="Venue overview"
      className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-4"
    >
      <p
        aria-hidden="true"
        className="mx-auto w-2/3 rounded-t-md rounded-b-[2rem] bg-slate-900 py-2 text-center text-xs font-bold tracking-[0.3em] text-white uppercase"
      >
        Stage
      </p>
      <ul className="grid max-h-96 grid-cols-2 gap-2 overflow-y-auto p-1 sm:grid-cols-3">
        {sections.map((section) => {
          const soldOut = section.available_seats === 0;
          const pressed = section.name === chosen;
          return (
            <li key={section.name} className="min-w-0">
              <button
                type="button"
                aria-pressed={pressed}
                aria-disabled={soldOut || undefined}
                onClick={() => {
                  if (!soldOut) {
                    onChoose(section.name);
                  }
                }}
                className={cn(
                  'flex size-full min-h-20 flex-col items-center justify-center rounded-lg border-2 p-2 text-center text-xs focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-slate-900',
                  soldOut
                    ? soldOutLook
                    : tierLooks[tierOf(section.min_price_minor)],
                  pressed && 'ring-4 ring-slate-900',
                )}
              >
                <span className="text-sm font-bold break-all">
                  <span className="sr-only">Section </span>
                  {section.name}
                </span>{' '}
                {soldOut ? (
                  <span className="font-semibold uppercase">Sold out</span>
                ) : (
                  <>
                    <span>
                      {section.available_seats.toLocaleString()} available
                    </span>{' '}
                    <span>from {money(section.min_price_minor)}</span>
                  </>
                )}
              </button>
            </li>
          );
        })}
      </ul>
      <ul
        aria-label="Price legend"
        className="flex flex-wrap gap-x-4 gap-y-1 text-xs"
      >
        {tiers.map((tier, index) => (
          <li key={tier.fromMinor} className="flex items-center gap-2">
            <span
              aria-hidden="true"
              className={cn('size-4 rounded border-2', tierLooks[index])}
            />
            Section price {range(tier)}
          </li>
        ))}
      </ul>
      <p className="text-xs text-slate-600">
        Sections are shown in name order, not at their real positions.
      </p>
    </section>
  );
}
