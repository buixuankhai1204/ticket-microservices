import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw/http';
import { describe, expect, it } from 'vitest';
import { testSeat } from '@/features/seats/testing/seat';
import { server } from '@/shared/testing/server';
import { testToken } from '@/shared/testing/token';
import { emptyMenu } from './testing/emptyMenu';
import { renderApp } from './testing/renderApp';

describe('seat selection', () => {
  it('marks the screen, lists the four seat states and names each seat by its state', async () => {
    server.use(
      emptyMenu(),
      http.get('*/api/v1/events/event-1', () =>
        HttpResponse.json({
          id: 'event-1',
          name: 'Opening night',
          description: '',
          venue: 'Hall',
          starts_at: '2099-01-01T19:00:00Z',
          ends_at: '2099-01-01T21:00:00Z',
        }),
      ),
      http.get('*/api/v1/events/event-1/seats', () =>
        HttpResponse.json({
          data: [
            testSeat('A 1 1'),
            testSeat('A 1 2'),
            testSeat('A 1 3', { status: 'reserved' }),
            testSeat('A 1 4', { status: 'booked' }),
          ],
          pagination: { limit: 100, offset: 0, total: 4, has_more: false },
        }),
      ),
    );
    renderApp('/events/event-1/book');
    const user = userEvent.setup();

    await user.click(
      await screen.findByRole('button', { name: /^A, row 1, seat 2,/ }),
    );

    expect(screen.getByText('Screen')).toBeVisible();
    const bar = within(
      document.querySelector<HTMLElement>('[data-sticky-bar]')!,
    );
    expect(bar.getByText('A, row 1, seat 2')).toBeVisible();
    expect(bar.getByText('Total for 1 seat: $50.00')).toBeVisible();
    expect(
      within(screen.getByRole('list', { name: 'Seat legend' }))
        .getAllByRole('listitem')
        .map((item) => item.textContent?.replace(/^\S/, '')),
    ).toEqual(['Available', 'Selected', 'Reserved', 'Booked']);
    expect(
      screen
        .getAllByRole('button', { name: /^A, row 1, seat \d,/ })
        .map((seat) => seat.getAttribute('aria-label')?.split(', ').pop()),
    ).toEqual(['available', 'selected', 'reserved', 'booked']);
  });

  it('picks the best seats only from the section being looked at', async () => {
    server.use(
      emptyMenu(),
      http.get('*/api/v1/events/event-1', () =>
        HttpResponse.json({
          id: 'event-1',
          name: 'Opening night',
          description: '',
          venue: 'Hall',
          starts_at: '2099-01-01T19:00:00Z',
          ends_at: '2099-01-01T21:00:00Z',
        }),
      ),
      http.get('*/api/v1/events/event-1/seats', () =>
        HttpResponse.json({
          data: [
            testSeat('A 1 1', { price_minor: 100 }),
            testSeat('A 1 2', { price_minor: 100 }),
            testSeat('B 1 1'),
            testSeat('B 1 2'),
          ],
          pagination: { limit: 100, offset: 0, total: 4, has_more: false },
        }),
      ),
    );
    renderApp('/events/event-1/book');
    const user = userEvent.setup();

    await user.click(
      await screen.findByRole('button', { name: /^Section ?B/ }),
    );
    await user.click(
      screen.getByRole('button', { name: 'Pick best available' }),
    );

    expect(await screen.findByText('Total for 2 seats: $100.00')).toBeVisible();
    expect(
      screen.getByRole('button', { name: /^B, row 1, seat 1,/ }),
    ).toHaveAttribute('aria-pressed', 'true');
  });

  it('stops at ten, survives sign in and drops a seat taken meanwhile', async () => {
    let firstSeatStatus = 'available';
    server.use(
      emptyMenu(),
      http.get('*/api/v1/events/event-1', () =>
        HttpResponse.json({
          id: 'event-1',
          name: 'Opening night',
          description: '',
          venue: 'Hall',
          starts_at: '2099-01-01T19:00:00Z',
          ends_at: '2099-01-01T21:00:00Z',
        }),
      ),
      http.get('*/api/v1/events/event-1/seats', () =>
        HttpResponse.json({
          data: Array.from({ length: 11 }, (_, index) =>
            testSeat(`A 1 ${index + 1}`, {
              status: index === 0 ? firstSeatStatus : 'available',
            }),
          ),
          pagination: { limit: 100, offset: 0, total: 11, has_more: false },
        }),
      ),
      http.post('*/api/v1/auth/login', () =>
        HttpResponse.json({ token: testToken() }),
      ),
    );
    const { client } = renderApp('/events/event-1/book');
    const user = userEvent.setup();
    const seat = (number: number) =>
      screen.getByRole('button', {
        name: new RegExp(`^A, row 1, seat ${number},`),
      });
    const summary = () =>
      within(screen.getByRole('region', { name: 'Your selection' }));

    await screen.findByRole('grid');
    for (let number = 1; number <= 11; number += 1) {
      await user.click(seat(number));
    }
    expect(summary().getByText(/up to 10 seats/)).toBeVisible();
    expect(summary().getByText('Total for 10 seats: $500.00')).toBeVisible();
    expect(seat(11)).toHaveAttribute('aria-pressed', 'false');

    await user.click(screen.getByRole('link', { name: 'Sign in to book' }));
    await user.type(await screen.findByLabelText('Email'), 'ana@example.com');
    await user.type(screen.getByLabelText('Password'), 'password');
    await user.click(screen.getByRole('button', { name: 'Sign in' }));
    await screen.findByRole('grid');
    expect(
      await screen.findByText('Total for 10 seats: $500.00'),
    ).toBeVisible();

    firstSeatStatus = 'reserved';
    await client.invalidateQueries({ queryKey: ['seats'] });

    expect(await screen.findByText('Total for 9 seats: $450.00')).toBeVisible();
    expect(
      summary().getByText(/removed from your selection/),
    ).toHaveTextContent('A, row 1, seat 1.');
    expect(seat(1)).toHaveAttribute('aria-disabled', 'true');
  });
});
