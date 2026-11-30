import { formatMoney } from '@/shared/lib/money';
import { SEAT_CURRENCY } from '@/shared/lib/seatCurrency';
import { EmptyState } from '@/shared/ui/EmptyState';
import { ErrorState } from '@/shared/ui/ErrorState';
import { Notice } from '@/shared/ui/Notice';
import { SelectField } from '@/shared/ui/SelectField';
import { LoadingState } from '@/shared/ui/Skeleton';
import { MAX_SEATS_SHOWN, type Section } from '../api/seats';
import type { VenueSeats } from '../model/useVenueSeats';
import { SeatGrid, type SeatChoice } from './SeatGrid';
import { SeatLegend } from './SeatLegend';

function sectionLabel(section: Section): string {
  const price = formatMoney(section.min_price_minor, SEAT_CURRENCY);
  return `${section.name}: ${section.available_seats.toLocaleString()} of ${section.total_seats.toLocaleString()} available, from ${price}`;
}

function RefreshError({ error, retry }: { error: Error; retry: () => void }) {
  return (
    <ErrorState
      error={error}
      message="The seat map could not be refreshed and may be out of date."
      onRetry={retry}
    />
  );
}

function SectionMap({ venue, ...choice }: SeatChoice & { venue: VenueSeats }) {
  const { sections, orderedSections, section, sectionSeats } = venue;

  if (sections.isPending) {
    return <LoadingState label="Loading the sections" />;
  }
  if (!orderedSections) {
    return (
      <ErrorState error={sections.error} onRetry={() => sections.refetch()} />
    );
  }

  const data = sectionSeats.data;
  return (
    <div className="flex flex-col gap-4">
      <SelectField
        label="Section"
        hint="This venue is shown one section at a time."
        value={section ?? ''}
        onChange={(change) => venue.chooseSection(change.target.value)}
        options={orderedSections.map((each) => ({
          value: each.name,
          label: sectionLabel(each),
        }))}
      />
      <SeatLegend />
      {sectionSeats.isPending && <LoadingState label="Loading the seats" />}
      {sectionSeats.error && (
        <RefreshError
          error={sectionSeats.error}
          retry={() => void sectionSeats.refetch()}
        />
      )}
      {data &&
        (data.seats ? (
          <SeatGrid key={section} seats={data.seats} {...choice} />
        ) : (
          <Notice tone="warning">
            This section has {data.total.toLocaleString()} seats. The seat map
            shows up to {MAX_SEATS_SHOWN.toLocaleString()} at a time.
          </Notice>
        ))}
    </div>
  );
}

export function SeatMap({
  venue,
  ...choice
}: SeatChoice & { venue: VenueSeats }) {
  const { data, error, isPending, refetch } = venue.map;

  if (isPending) {
    return <LoadingState label="Loading the seat map" />;
  }
  if (!data) {
    return <ErrorState error={error} onRetry={() => refetch()} />;
  }
  if (!data.seats) {
    return <SectionMap venue={venue} {...choice} />;
  }
  if (data.seats.length === 0) {
    return <EmptyState title="This event has no seats" />;
  }

  return (
    <div className="flex flex-col gap-4">
      {error && <RefreshError error={error} retry={() => void refetch()} />}
      <SeatLegend />
      <SeatGrid seats={data.seats} {...choice} />
    </div>
  );
}
