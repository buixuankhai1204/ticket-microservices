import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw/http';
import { describe, expect, it } from 'vitest';
import { testBooking } from '@/features/bookings/testing/booking';
import { testSeat } from '@/features/seats/testing/seat';
import { sessionStore } from '@/shared/session/sessionStore';
import { server } from '@/shared/testing/server';
import { testToken } from '@/shared/testing/token';
import { emptyMenu } from './testing/emptyMenu';
import { renderApp } from './testing/renderApp';

describe('a venue too large for one map', () => {
  it('shows one section at a time and keeps seats chosen in others', async () => {
    sessionStore.signIn(testToken());
    const taken = new Set<string>();
    const soldOut = new Set<string>();
    const booked: unknown[] = [];
    const seats = () =>
      ['Stand 2 1 1', 'Stand 10 1 1', 'Stand 10 1 2'].map((position) => {
        const [word, name, row, number] = position.split(' ');
        const seat = testSeat(`${word}${name} ${row} ${number}`);
        return taken.has(seat.id) ? { ...seat, status: 'reserved' } : seat;
      });
    const page = (data: object[], total = data.length) =>
      HttpResponse.json({
        data,
        pagination: { limit: 100, offset: 0, total, has_more: false },
      });
    server.use(
      emptyMenu(),
      http.get('*/api/v1/events/event-1', () =>
        HttpResponse.json({
          id: 'event-1',
          name: 'Stadium night',
          description: '',
          venue: 'Stadium',
          starts_at: '2099-01-01T19:00:00Z',
          ends_at: '2099-01-01T21:00:00Z',
        }),
      ),
      http.get('*/api/v1/events/event-1/sections', () =>
        page(
          ['Stand10', 'Stand2'].map((name) => ({
            name,
            total_seats: 1500,
            available_seats: soldOut.has(name) ? 0 : 1400,
            min_price_minor: 5000,
          })),
        ),
      ),
      http.get('*/api/v1/events/event-1/seats', ({ request }) => {
        const query = new URL(request.url).searchParams;
        const ids = query.get('ids')?.split(',');
        const section = query.get('section');
        if (ids) {
          return page(seats().filter((seat) => ids.includes(seat.id)));
        }
        return section
          ? page(seats().filter((seat) => seat.section === section))
          : page([], 3000);
      }),
      http.post('*/api/v1/bookings', async ({ request }) => {
        booked.push(await request.json());
        return HttpResponse.json(testBooking(), { status: 202 });
      }),
      http.get('*/api/v1/bookings/booking-1', () =>
        HttpResponse.json(testBooking()),
      ),
    );
    const { client } = renderApp('/events/event-1/book');
    const user = userEvent.setup();
    const seat = (name: string) =>
      screen.findByRole('button', { name: new RegExp(`^${name},`) });
    const section = await screen.findByLabelText('Section');
    expect(section).toHaveValue('Stand2');

    await user.click(await seat('Stand2, row 1, seat 1'));
    soldOut.add('Stand2');
    await client.invalidateQueries({ queryKey: ['seats'] });
    await screen.findByRole('option', { name: /^Stand2: 0 of/ });
    expect(section).toHaveValue('Stand2');
    await user.selectOptions(section, 'Stand10');
    await user.click(await seat('Stand10, row 1, seat 2'));
    await user.click(await seat('Stand10, row 1, seat 1'));
    expect(await screen.findByText('Total for 3 seats: $150.00')).toBeVisible();

    taken.add('Stand2 1 1');
    await client.invalidateQueries({ queryKey: ['seats'] });

    expect(await screen.findByText('Total for 2 seats: $100.00')).toBeVisible();
    const summary = within(
      screen.getByRole('region', { name: 'Your selection' }),
    );
    expect(summary.getByText(/removed from your selection/)).toHaveTextContent(
      'Stand2, row 1, seat 1.',
    );

    await user.click(screen.getByRole('button', { name: 'Continue' }));
    await screen.findByText('Reserving your seats…');
    expect(booked).toEqual([
      { event_id: 'event-1', seat_ids: ['Stand10 1 2', 'Stand10 1 1'] },
    ]);
  });
});
