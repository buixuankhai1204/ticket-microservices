import { z } from 'zod';
import { parseAmount } from '@/shared/lib/amount';
import { SEAT_CURRENCY } from '@/shared/lib/seatCurrency';
import { countSeats } from './seatCount';

const EVENT_LIMITS = {
  seats: 200_000,
  bodyBytes: 1_048_576,
  name: 200,
  venue: 200,
  description: 5_000,
  sectionName: 50,
};

const PRICE_HELP = 'Enter a price such as 25 or 25.50.';

const withinLength = (max: number) => (value: string) =>
  [...value].length <= max;

const requiredText = (what: string, max: number) =>
  z
    .string()
    .trim()
    .min(1, `Enter ${what}.`)
    .refine(withinLength(max), `Use at most ${max} characters.`);

const count = z
  .string()
  .trim()
  .regex(/^[1-9]\d*$/, 'Enter a whole number from 1.')
  .transform(Number);

const section = z.object({
  name: requiredText('a section name', EVENT_LIMITS.sectionName),
  rows: count,
  seatsPerRow: count,
  price: z
    .string()
    .refine((value) => parseAmount(value, SEAT_CURRENCY) !== null, PRICE_HELP),
});

const exception = z.object({
  section: z.string().trim().min(1, 'Choose a section.'),
  row: count,
  number: count,
  change: z.enum(['remove', 'price']),
  price: z.string(),
});

const fields = z.object({
  name: requiredText('a name', EVENT_LIMITS.name),
  venue: requiredText('a venue', EVENT_LIMITS.venue),
  description: z
    .string()
    .refine(
      withinLength(EVENT_LIMITS.description),
      `Use at most ${EVENT_LIMITS.description} characters.`,
    ),
  startsAt: z.string().min(1, 'Enter when it starts.'),
  endsAt: z.string().min(1, 'Enter when it ends.'),
  sections: z.array(section).min(1, 'Add at least one section.'),
  exceptions: z.array(exception),
});

type Fields = z.output<typeof fields>;

function toRequest(values: Fields) {
  return {
    name: values.name,
    description: values.description,
    venue: values.venue,
    starts_at: new Date(values.startsAt).toISOString(),
    ends_at: new Date(values.endsAt).toISOString(),
    status: 'draft' as const,
    layout: {
      sections: values.sections.map((each) => ({
        name: each.name,
        rows: each.rows,
        seats_per_row: each.seatsPerRow,
        price_minor: parseAmount(each.price, SEAT_CURRENCY) ?? 0,
      })),
      exceptions: values.exceptions.map((each) => ({
        section: each.section,
        row: String(each.row),
        number: String(each.number),
        remove: each.change === 'remove',
        ...(each.change === 'price' && {
          price_minor: parseAmount(each.price, SEAT_CURRENCY) ?? 0,
        }),
      })),
    },
  };
}

export type NewEventRequest = ReturnType<typeof toRequest>;

function checkLayout(values: Fields, context: z.RefinementCtx) {
  const report = (path: (string | number)[], message: string) =>
    context.addIssue({ code: 'custom', path, message });

  if (Date.parse(values.endsAt) <= Date.parse(values.startsAt)) {
    report(['endsAt'], 'The end must be after the start.');
  }

  const sizes = new Map<string, Fields['sections'][number]>();
  values.sections.forEach((each, index) => {
    if (sizes.has(each.name)) {
      report(['sections', index, 'name'], 'Section names must differ.');
    }
    sizes.set(each.name, each);
  });

  const seen = new Set<string>();
  values.exceptions.forEach((each, index) => {
    const at = (field: string) => ['exceptions', index, field];
    const size = sizes.get(each.section);
    if (!size) {
      report(at('section'), 'This section does not exist.');
      return;
    }
    if (each.row > size.rows) {
      report(at('row'), `This section has ${size.rows} rows.`);
    }
    if (each.number > size.seatsPerRow) {
      report(at('number'), `Rows here have ${size.seatsPerRow} seats.`);
    }
    if (
      each.change === 'price' &&
      parseAmount(each.price, SEAT_CURRENCY) === null
    ) {
      report(at('price'), PRICE_HELP);
    }
    const seat = JSON.stringify([each.section, each.row, each.number]);
    if (seen.has(seat)) {
      report(at('number'), 'This seat already has a change.');
    }
    seen.add(seat);
  });

  const gross = values.sections.reduce(
    (sum, each) => sum + each.rows * each.seatsPerRow,
    0,
  );
  if (gross > EVENT_LIMITS.seats) {
    report(
      ['sections'],
      `An event holds at most ${EVENT_LIMITS.seats.toLocaleString('en')} seats, counted before removals.`,
    );
    return;
  }

  const remaining = countSeats(
    values.sections.map((each) => ({
      name: each.name,
      rows: String(each.rows),
      seatsPerRow: String(each.seatsPerRow),
    })),
    values.exceptions.map((each) => ({
      ...each,
      row: String(each.row),
      number: String(each.number),
    })),
  );
  if (remaining < 1) {
    report(['sections'], 'At least one seat must remain.');
  }

  const bytes = new TextEncoder().encode(
    JSON.stringify(toRequest(values)),
  ).length;
  if (bytes > EVENT_LIMITS.bodyBytes) {
    report(
      ['sections'],
      'This layout is too large to send. Use fewer changes.',
    );
  }
}

export const eventFormSchema = fields
  .superRefine(checkLayout)
  .transform(toRequest);

export type EventFormValues = z.input<typeof eventFormSchema>;
