import { act, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw/http';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Booking } from '@/features/bookings/api/bookings';
import { testBooking } from '@/features/bookings/testing/booking';
import { testMembership } from '@/features/membership/testing/membership';
import { testSeat } from '@/features/seats/testing/seat';
import { sessionStore } from '@/shared/session/sessionStore';
import { server } from '@/shared/testing/server';
import { testToken } from '@/shared/testing/token';
import { emptyMenu } from './testing/emptyMenu';
import { noOrders } from './testing/noOrders';
import { renderApp } from './testing/renderApp';

const held = (overrides: Partial<Booking> = {}) =>
  testBooking({
    status: 'held',
    hold_seconds_remaining: 600,
    seat_ids: ['A 1 1', 'A 1 2'],
    subtotal_minor: 10_000,
    total_minor: 10_000,
    ...overrides,
  });

function shop(booking: () => Booking) {
  sessionStore.signIn(testToken());
  const orders: unknown[] = [];
  server.use(
    emptyMenu(),
    noOrders(),
    http.post('*/api/v1/product-orders', async ({ request }) => {
      orders.push(await request.json());
      return HttpResponse.json({}, { status: 500 });
    }),
    http.get('*/api/v1/membership', () => HttpResponse.json(testMembership())),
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
        data: [testSeat('A 1 1'), testSeat('A 1 2')],
        pagination: { limit: 100, offset: 0, total: 2, has_more: false },
      }),
    ),
    http.get('*/api/v1/bookings/booking-1', () => HttpResponse.json(booking())),
  );
  return orders;
}

const skip = async (user: ReturnType<typeof userEvent.setup>) =>
  user.click(
    await screen.findByRole('button', { name: 'Skip food and drinks' }),
  );

const current = () =>
  screen
    .getAllByRole('listitem')
    .find((item) => item.getAttribute('aria-current') === 'step')?.textContent;

describe('the held steps of a booking', () => {
  afterEach(() => vi.useRealTimers());

  it('skips food and drinks without an order, keeps the countdown and goes back', async () => {
    const orders = shop(() => held());
    renderApp('/bookings/booking-1');
    const user = userEvent.setup();

    expect(await screen.findByRole('timer')).toBeVisible();
    expect(current()).toContain('Food and drinks');
    await skip(user);

    expect(
      await screen.findByRole('button', { name: 'Confirm booking' }),
    ).toBeEnabled();
    expect(current()).toContain('Review');
    expect(screen.getByRole('timer')).toBeVisible();
    expect(
      screen.getByRole('button', { name: 'Cancel booking' }),
    ).toBeVisible();
    expect(orders).toHaveLength(0);

    await user.click(
      screen.getByRole('button', { name: 'Back to food and drinks' }),
    );
    expect(current()).toContain('Food and drinks');
    expect(screen.getByRole('timer')).toBeVisible();
  });

  it('disables Confirm and offers Start again when the hold reaches zero', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    shop(() => held({ hold_seconds_remaining: 3 }));
    renderApp('/bookings/booking-1');
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    await skip(user);
    await screen.findByRole('button', { name: 'Confirm booking' });

    await act(() => vi.advanceTimersByTimeAsync(3_500));

    expect(
      screen.getByRole('button', { name: 'Confirm booking' }),
    ).toBeDisabled();
    expect(screen.getByText(/seat hold has expired/)).toBeVisible();
    expect(screen.queryByRole('timer')).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Start again' })).toBeVisible();
  });

  it('sends one confirm for a double click and opens the ticket with its reference', async () => {
    let booking = held();
    let confirms = 0;
    shop(() => booking);
    server.use(
      http.post('*/api/v1/bookings/booking-1/confirm', () => {
        confirms += 1;
        booking = held({ status: 'confirmed' });
        return HttpResponse.json(booking);
      }),
    );
    renderApp('/bookings/booking-1');
    const user = userEvent.setup();
    await skip(user);

    await user.dblClick(
      await screen.findByRole('button', { name: 'Confirm booking' }),
    );

    expect(await screen.findByText('Your booking is confirmed.')).toBeVisible();
    expect(confirms).toBe(1);
    expect(current()).toContain('Ticket');
    expect(screen.getByText('booking-1')).toBeVisible();
    expect(screen.getByRole('button', { name: 'Print ticket' })).toBeVisible();
  });

  it.each([
    ['still held', () => held(), true],
    ['confirmed', () => held({ status: 'confirmed' }), false],
  ])(
    'reads the booking before offering Retry after a confirm times out and it is %s',
    async (_, afterTimeout, retryOffered) => {
      let booking = held();
      let confirms = 0;
      shop(() => booking);
      server.use(
        http.post('*/api/v1/bookings/booking-1/confirm', () => {
          confirms += 1;
          booking = afterTimeout();
          return new HttpResponse(null, { status: 504 });
        }),
      );
      renderApp('/bookings/booking-1');
      const user = userEvent.setup();
      await skip(user);

      await user.click(
        await screen.findByRole('button', { name: 'Confirm booking' }),
      );

      if (retryOffered) {
        expect(await screen.findByText(/did not go through/)).toBeVisible();
        expect(
          screen.getByRole('button', { name: 'Confirm booking' }),
        ).toBeEnabled();
      } else {
        expect(
          await screen.findByText('Your booking is confirmed.'),
        ).toBeVisible();
      }
      expect(confirms).toBe(1);
    },
  );

  it('releases the hold and returns to Seats with the previous selection', async () => {
    let booking = held();
    shop(() => booking);
    server.use(
      http.post('*/api/v1/bookings/booking-1/cancel', () => {
        booking = held({
          status: 'cancelled',
          failure_reason: 'user_cancelled',
        });
        return HttpResponse.json(booking);
      }),
    );
    const { router } = renderApp('/bookings/booking-1');
    const user = userEvent.setup();

    await user.click(
      await screen.findByRole('button', { name: 'Change seats' }),
    );
    await user.click(screen.getByRole('button', { name: 'Yes, change seats' }));

    await waitFor(() =>
      expect(router.state.location.pathname).toBe('/events/event-1/book'),
    );
    expect(await screen.findByText('Total for 2 seats: $100.00')).toBeVisible();
  });

  it('keeps the hold running when releasing the seats fails', async () => {
    shop(() => held());
    server.use(
      http.post(
        '*/api/v1/bookings/booking-1/cancel',
        () => new HttpResponse(null, { status: 500 }),
      ),
    );
    const { router } = renderApp('/bookings/booking-1');
    const user = userEvent.setup();

    await user.click(
      await screen.findByRole('button', { name: 'Change seats' }),
    );
    await user.click(screen.getByRole('button', { name: 'Yes, change seats' }));

    expect(await screen.findByRole('alert')).toBeVisible();
    expect(router.state.location.pathname).toBe('/bookings/booking-1');
    expect(screen.getByRole('timer')).toBeVisible();
    expect(screen.getByRole('button', { name: 'Change seats' })).toBeVisible();
  });

  it('ends on the cancelled booking after a 409 on confirm and sends one confirm', async () => {
    let booking = held();
    let confirms = 0;
    shop(() => booking);
    server.use(
      http.post('*/api/v1/bookings/booking-1/confirm', () => {
        confirms += 1;
        booking = held({ status: 'cancelled', failure_reason: 'hold_expired' });
        return HttpResponse.json({ error: 'hold expired' }, { status: 409 });
      }),
    );
    renderApp('/bookings/booking-1');
    const user = userEvent.setup();
    await skip(user);

    await user.click(
      await screen.findByRole('button', { name: 'Confirm booking' }),
    );

    expect(await screen.findByText(/hold ran out/)).toBeVisible();
    expect(screen.getByRole('link', { name: 'Start again' })).toBeVisible();
    expect(confirms).toBe(1);
  });

  it('says the booking can no longer be confirmed when a 409 leaves it held', async () => {
    shop(() => held());
    server.use(
      http.post('*/api/v1/bookings/booking-1/confirm', () =>
        HttpResponse.json({ error: 'conflict' }, { status: 409 }),
      ),
    );
    renderApp('/bookings/booking-1');
    const user = userEvent.setup();
    await skip(user);

    await user.click(
      await screen.findByRole('button', { name: 'Confirm booking' }),
    );

    expect(
      await screen.findByText('This booking can no longer be confirmed.'),
    ).toBeVisible();
  });

  it('checks again instead of confirming twice when a lost connection is followed by a failed read', async () => {
    let booking = held();
    let confirms = 0;
    let failReads = false;
    let reads = 0;
    shop(() => booking);
    server.use(
      http.get('*/api/v1/bookings/booking-1', () => {
        reads += 1;
        return failReads
          ? new HttpResponse(null, { status: 500 })
          : HttpResponse.json(booking);
      }),
      http.post('*/api/v1/bookings/booking-1/confirm', () => {
        confirms += 1;
        failReads = true;
        booking = held({ status: 'confirmed' });
        return HttpResponse.error();
      }),
    );
    renderApp('/bookings/booking-1');
    const user = userEvent.setup();
    await skip(user);

    await user.click(
      await screen.findByRole('button', { name: 'Confirm booking' }),
    );
    const checkAgain = await screen.findByRole('button', {
      name: 'Check again',
    });
    const readsBefore = reads;
    failReads = false;
    await user.click(checkAgain);

    expect(await screen.findByText('Your booking is confirmed.')).toBeVisible();
    expect(reads).toBeGreaterThan(readsBefore);
    expect(confirms).toBe(1);
  });
});

describe('the Seats step after Change seats', () => {
  afterEach(() => vi.useRealTimers());

  function seatsReadAs(...answers: ('reserved' | 'available')[]) {
    sessionStore.signIn(testToken());
    sessionStorage.setItem(
      'tickets.selection.event-1',
      JSON.stringify(['A 1 1', 'A 1 2']),
    );
    const seats = { reads: 0, answers };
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
      http.get('*/api/v1/events/event-1/seats', () => {
        const status =
          seats.answers[Math.min(seats.reads, seats.answers.length - 1)] ??
          'available';
        seats.reads += 1;
        return HttpResponse.json({
          data: [testSeat('A 1 1', { status }), testSeat('A 1 2', { status })],
          pagination: { limit: 100, offset: 0, total: 2, has_more: false },
        });
      }),
    );
    return seats;
  }

  const arrive = (
    router: ReturnType<typeof renderApp>['router'],
    released = ['A 1 1', 'A 1 2'],
  ) =>
    act(() => router.navigate('/events/event-1/book', { state: { released } }));

  it('keeps the restored seats while they read reserved and refreshes until they are available', async () => {
    const seats = seatsReadAs('reserved', 'available');
    const { router } = renderApp('/');

    await arrive(router);

    expect(await screen.findByText('Total for 2 seats: $100.00')).toBeVisible();
    expect(screen.getByText(/Releasing your seats/)).toBeVisible();
    expect(screen.getByRole('button', { name: 'Continue' })).toBeDisabled();
    await waitFor(() => expect(seats.reads).toBeGreaterThanOrEqual(2), {
      timeout: 4_000,
    });
    await waitFor(
      () =>
        expect(
          screen.queryByText(/Releasing your seats/),
        ).not.toBeInTheDocument(),
      { timeout: 4_000 },
    );
    expect(screen.getByText('Total for 2 seats: $100.00')).toBeVisible();
    expect(screen.getByRole('button', { name: 'Continue' })).toBeEnabled();
  });

  it('drops a restored seat that is still reserved once the window has passed', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    seatsReadAs('reserved');
    const { router } = renderApp('/');

    await arrive(router);
    expect(await screen.findByText('Total for 2 seats: $100.00')).toBeVisible();
    await act(() => vi.advanceTimersByTimeAsync(11_000));

    expect(screen.queryByText(/Total for 2 seats/)).not.toBeInTheDocument();
    expect(screen.queryByText(/Releasing your seats/)).not.toBeInTheDocument();
  });

  it('holds the released seats only the first time the history entry is shown', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const seats = seatsReadAs('available');
    const { router } = renderApp('/');
    await arrive(router);
    expect(await screen.findByText('Total for 2 seats: $100.00')).toBeVisible();
    await act(() => vi.advanceTimersByTimeAsync(11_000));
    await act(() => vi.advanceTimersByTimeAsync(11_000));

    seats.answers = ['reserved'];
    await act(() => router.navigate('/'));
    await act(() => router.navigate(-1));

    expect(
      await screen.findByText(/No longer available .*A, row 1, seat 1/),
    ).toBeVisible();
    expect(screen.queryByText(/Releasing your seats/)).not.toBeInTheDocument();
    expect(screen.queryByText(/Total for 2 seats/)).not.toBeInTheDocument();
  });

  it('drops a reserved seat it was not told was released while still holding the released one', async () => {
    seatsReadAs('reserved');
    const { router } = renderApp('/');

    await arrive(router, ['A 1 1']);

    expect(await screen.findByText('Total for 1 seat: $50.00')).toBeVisible();
    expect(screen.getByText(/Releasing your seats/)).toBeVisible();
    expect(
      screen.getByText(/No longer available .*A, row 1, seat 2/),
    ).toBeVisible();
  });

  it('drops a seat the visitor picked that reads reserved straight away', async () => {
    seatsReadAs('reserved');
    const { router } = renderApp('/');

    await act(() => router.navigate('/events/event-1/book'));

    await screen.findByRole('button', {
      name: /^A, row 1, seat 1, .*reserved/,
    });
    expect(screen.queryByText(/Total for 2 seats/)).not.toBeInTheDocument();
  });
});
