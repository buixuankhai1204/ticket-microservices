import type { ReactNode } from 'react';
import { parseAmount } from '@/shared/lib/amount';
import { deviceTimeZone, formatDateTime } from '@/shared/lib/dates';
import { formatMoney } from '@/shared/lib/money';
import { SEAT_CURRENCY } from '@/shared/lib/seatCurrency';
import { Button } from '@/shared/ui/Button';
import type { EventFormValues } from '../model/eventForm';
import { BASICS, SCHEDULE, SEATING } from '../model/eventWizard';
import { countSeats } from '../model/seatCount';

function price(text: string) {
  return formatMoney(parseAmount(text, SEAT_CURRENCY) ?? 0, SEAT_CURRENCY);
}

function localTime(text: string) {
  const time = Date.parse(text);
  return Number.isNaN(time)
    ? text
    : formatDateTime(new Date(time).toISOString());
}

function Group({
  title,
  editLabel,
  onEdit,
  children,
}: {
  title: string;
  editLabel: string;
  onEdit: () => void;
  children: ReactNode;
}) {
  return (
    <section
      aria-label={title}
      className="flex flex-col gap-2 rounded-card border border-line bg-surface p-4"
    >
      <div className="flex items-center justify-between gap-3">
        <h3 className="font-semibold">{title}</h3>
        <Button variant="ghost" onClick={onEdit}>
          {editLabel}
        </Button>
      </div>
      {children}
    </section>
  );
}

function Row({ term, children }: { term: string; children: ReactNode }) {
  return (
    <div className="grid grid-cols-1 gap-1 sm:grid-cols-4">
      <dt className="text-small text-ink-muted">{term}</dt>
      <dd className="min-w-0 break-words sm:col-span-3">{children}</dd>
    </div>
  );
}

export function EventReview({
  values,
  onEdit,
}: {
  values: EventFormValues;
  onEdit: (step: number) => void;
}) {
  return (
    <div className="flex flex-col gap-4">
      <Group
        title="Basics"
        editLabel="Edit basics"
        onEdit={() => onEdit(BASICS)}
      >
        <dl className="flex flex-col gap-2">
          <Row term="Name">{values.name.trim()}</Row>
          <Row term="Venue">{values.venue.trim()}</Row>
          <Row term="Description">{values.description.trim() || 'None'}</Row>
        </dl>
      </Group>
      <Group
        title="Schedule"
        editLabel="Edit schedule"
        onEdit={() => onEdit(SCHEDULE)}
      >
        <dl className="flex flex-col gap-2">
          <Row term="Starts">{localTime(values.startsAt)}</Row>
          <Row term="Ends">{localTime(values.endsAt)}</Row>
          <Row term="Time zone">{deviceTimeZone()}</Row>
        </dl>
      </Group>
      <Group
        title="Seating"
        editLabel="Edit seating"
        onEdit={() => onEdit(SEATING)}
      >
        <ul className="flex flex-col gap-1">
          {values.sections.map((each, index) => (
            <li key={index}>
              {each.name.trim()}: {each.rows.trim()} rows of{' '}
              {each.seatsPerRow.trim()} seats at {price(each.price)}
            </li>
          ))}
        </ul>
        {values.exceptions.length > 0 && (
          <ul className="flex flex-col gap-1 text-small text-ink-muted">
            {values.exceptions.map((each, index) => (
              <li key={index}>
                {each.section}, row {each.row.trim()}, seat {each.number.trim()}
                :{' '}
                {each.change === 'remove'
                  ? 'removed'
                  : `priced at ${price(each.price)}`}
              </li>
            ))}
          </ul>
        )}
        <p className="font-semibold">
          Seats:{' '}
          <output>
            {countSeats(values.sections, values.exceptions).toLocaleString(
              'en',
            )}
          </output>
        </p>
      </Group>
      <p className="text-small text-ink-muted">
        Saving creates a draft. Publishing is a separate step on the event page.
      </p>
    </div>
  );
}
