import { describe, expect, it } from 'vitest';
import { eventFormSchema, type EventFormValues } from './eventForm';
import { countSeats } from './seatCount';

const section = (name: string, rows: string, seatsPerRow: string) => ({
  name,
  rows,
  seatsPerRow,
  price: '25.50',
});

const change = (
  row: string,
  number: string,
  kind: 'remove' | 'price' = 'remove',
) => ({ section: 'A', row, number, change: kind, price: '40' });

const form = (overrides: Partial<EventFormValues>): EventFormValues => ({
  name: 'Opening night',
  venue: 'Hall',
  description: '',
  startsAt: '2027-01-01T19:00',
  endsAt: '2027-01-01T21:00',
  sections: [section('A', '2', '3')],
  exceptions: [],
  ...overrides,
});

const problems = (values: EventFormValues) =>
  eventFormSchema
    .safeParse(values)
    .error?.issues.map((issue) => issue.path.join('.')) ?? [];

describe('seat count', () => {
  it('takes away only removals of seats that exist, once each', () => {
    const count = countSeats(
      [section('A', '2', '3'), section('B', '1', '4')],
      [
        change('1', '1'),
        change('1', '1'),
        change('3', '1'),
        change('2', '2', 'price'),
      ],
    );

    expect(count).toBe(9);
  });
});

describe('event form', () => {
  it('sends minor units and seat positions as the service expects', () => {
    const request = eventFormSchema.parse(
      form({ exceptions: [change('1', '2'), change('2', '3', 'price')] }),
    );

    expect(request.layout).toEqual({
      sections: [{ name: 'A', rows: 2, seats_per_row: 3, price_minor: 2550 }],
      exceptions: [
        { section: 'A', row: '1', number: '2', remove: true },
        {
          section: 'A',
          row: '2',
          number: '3',
          remove: false,
          price_minor: 4000,
        },
      ],
    });
    expect(request.starts_at).toBe(new Date('2027-01-01T19:00').toISOString());
  });

  it('allows 200,000 seats and not one more, removals included', () => {
    const full = section('A', '1000', '200');

    expect(problems(form({ sections: [full] }))).toEqual([]);
    expect(
      problems(
        form({
          sections: [full, section('B', '1', '1')],
          exceptions: [change('1', '1')],
        }),
      ),
    ).toEqual(['sections']);
  });

  it('finds the layouts the service would refuse', () => {
    expect(
      problems(
        form({ sections: [section('A', '1', '1'), section(' A ', '1', '1')] }),
      ),
    ).toEqual(['sections.1.name']);
    expect(
      problems(form({ exceptions: [change('3', '1'), change('1', '4')] })),
    ).toEqual(['exceptions.0.row', 'exceptions.1.number']);
    expect(
      problems(form({ exceptions: [change('1', '1'), change('1', '01')] })),
    ).toEqual(['exceptions.1.number']);
    expect(
      problems(
        form({
          sections: [section('A', '1', '1')],
          exceptions: [change('1', '1')],
        }),
      ),
    ).toEqual(['sections']);
    expect(problems(form({ endsAt: '2027-01-01T19:00' }))).toEqual(['endsAt']);
  });

  it('still checks the layout while the dates are blank', () => {
    expect(
      problems(
        form({
          startsAt: '',
          endsAt: '',
          sections: [section('A', '2', '3'), section('A', '1', '1')],
        }),
      ),
    ).toEqual(['startsAt', 'endsAt', 'sections.1.name']);
  });
});
