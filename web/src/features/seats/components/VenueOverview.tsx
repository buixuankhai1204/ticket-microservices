import { formatMoney } from '@/shared/lib/money';
import { SEAT_CURRENCY } from '@/shared/lib/seatCurrency';
import { cn } from '@/shared/ui/cn';
import type { Section } from '../api/seats';
import { priceTiers, type PriceTier } from '../model/availability';

const tierLooks = [
  'border-tier-1 bg-tier-1-soft',
  'border-tier-2 bg-tier-2-soft',
  'border-tier-3 bg-tier-3-soft',
  'border-tier-4 bg-tier-4-soft',
];

const soldOutLook =
  'cursor-not-allowed border-dashed border-line-strong bg-[repeating-linear-gradient(45deg,var(--color-line)_0_6px,var(--color-surface-muted)_6px_12px)] text-ink-muted';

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
      className="flex flex-col gap-3 rounded-card border border-line bg-surface p-4"
    >
      <p
        aria-hidden="true"
        className="mx-auto w-2/3 rounded-t-control rounded-b-stage bg-chrome py-2 text-center text-caption font-bold tracking-[0.3em] text-chrome-ink uppercase"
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
                  'flex size-full min-h-20 flex-col items-center justify-center rounded-control border-2 p-2 text-center text-caption focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-focus',
                  soldOut
                    ? soldOutLook
                    : tierLooks[tierOf(section.min_price_minor)],
                  pressed && 'ring-4 ring-ink',
                )}
              >
                <span className="text-small font-bold break-all">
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
        className="flex flex-wrap gap-x-4 gap-y-1 text-caption"
      >
        {tiers.map((tier, index) => (
          <li key={tier.fromMinor} className="flex items-center gap-2">
            <span
              aria-hidden="true"
              className={cn(
                'size-4 rounded-control border-2',
                tierLooks[index],
              )}
            />
            Section price {range(tier)}
          </li>
        ))}
      </ul>
      <p className="text-caption text-ink-muted">
        Sections are shown in name order, not at their real positions.
      </p>
    </section>
  );
}
