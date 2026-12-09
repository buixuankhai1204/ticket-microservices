import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw/http';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Order } from '@/features/addons/api/orders';
import { testMenuItem } from '@/features/addons/testing/menu';
import { testOrder } from '@/features/addons/testing/order';
import { bookingKeys, type Booking } from '@/features/bookings/api/bookings';
import { testBooking } from '@/features/bookings/testing/booking';
import { testMembership } from '@/features/membership/testing/membership';
import { testSeat } from '@/features/seats/testing/seat';
import { sessionStore } from '@/shared/session/sessionStore';
import { server } from '@/shared/testing/server';
import { testToken } from '@/shared/testing/token';
import { emptyMenu } from './testing/emptyMenu';
import { renderApp } from './testing/renderApp';

function eventWithSeats() {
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
        data: [testSeat('A 1 1'), testSeat('A 1 2')],
        pagination: { limit: 100, offset: 0, total: 2, has_more: false },
      }),
    ),
  );
}

function answerBooking(answer: () => Response) {
  const sent: unknown[] = [];
  server.use(
    http.post('*/api/v1/bookings', async ({ request }) => {
      sent.push(await request.json());
      return answer();
    }),
  );
  return sent;
}

async function chooseSeatAndBook() {
  const user = userEvent.setup();
  await user.click(
    await screen.findByRole('button', { name: /^A, row 1, seat 2,/ }),
  );
  await user.dblClick(screen.getByRole('button', { name: 'Book 1 seat' }));
  return user;
}

describe('booking seats', () => {
  it('sends one booking and follows it on its own page', async () => {
    sessionStore.signIn(testToken());
    eventWithSeats();
    const created = testBooking({ seat_ids: ['A 1 2'] });
    const sent = answerBooking(() =>
      HttpResponse.json(created, { status: 202 }),
    );
    server.use(
      http.get('*/api/v1/bookings/booking-1', () => HttpResponse.json(created)),
    );
    const { router } = renderApp('/events/event-1');

    await chooseSeatAndBook();

    expect(await screen.findByText('Reserving your seats…')).toBeVisible();
    expect(router.state.location.pathname).toBe('/bookings/booking-1');
    expect(sent).toEqual([{ event_id: 'event-1', seat_ids: ['A 1 2'] }]);
    expect(sessionStorage.getItem('tickets.selection.event-1')).toBeNull();
  });

  it('explains the seat limit and lets the user change the selection', async () => {
    sessionStore.signIn(testToken());
    eventWithSeats();
    const sent = answerBooking(() =>
      HttpResponse.json({ error: 'seat limit reached' }, { status: 409 }),
    );
    renderApp('/events/event-1');

    const user = await chooseSeatAndBook();
    expect(await screen.findByText(/at most 10 seats/)).toBeVisible();
    const sentSoFar = sent.length;
    await user.click(screen.getByRole('button', { name: 'Book 1 seat' }));

    await waitFor(() => expect(sent).toHaveLength(sentSoFar + 1));
  });

  it('leaves the user where they are when the answer comes after they left', async () => {
    sessionStore.signIn(testToken());
    eventWithSeats();
    let answer = () => {};
    const held = new Promise<void>((resolve) => {
      answer = resolve;
    });
    server.use(
      http.post('*/api/v1/bookings', async () => {
        await held;
        return HttpResponse.json(testBooking({ seat_ids: ['A 1 2'] }), {
          status: 202,
        });
      }),
      http.get('*/api/v1/bookings', () =>
        HttpResponse.json({
          data: [],
          pagination: { limit: 20, offset: 0, total: 0, has_more: false },
        }),
      ),
    );
    const { router, client } = renderApp('/events/event-1');

    await chooseSeatAndBook();
    await act(() => router.navigate('/bookings'));
    answer();

    await waitFor(() =>
      expect(
        client.getQueryData(bookingKeys.detail('booking-1')),
      ).toBeDefined(),
    );
    expect(router.state.location.pathname).toBe('/bookings');
    expect(sessionStorage.getItem('tickets.selection.event-1')).toBeNull();
  });

  it.each([
    ['a server error', () => new HttpResponse(null, { status: 503 })],
    ['a lost connection', () => HttpResponse.error()],
  ])('does not resend after %s, and says to check', async (_, answer) => {
    sessionStore.signIn(testToken());
    eventWithSeats();
    const sent = answerBooking(answer);
    const { router } = renderApp('/events/event-1');

    await chooseSeatAndBook();

    expect(
      await screen.findByText(/could not confirm whether your booking/),
    ).toBeVisible();
    expect(router.state.location.pathname).toBe('/bookings');
    expect(sent).toHaveLength(1);
  });
});

function bookingWithAddOns(
  booking: () => ReturnType<typeof testBooking>,
  orders: () => Order[],
) {
  sessionStore.signIn(testToken());
  eventWithSeats();
  const reads: string[] = [];
  server.use(
    http.get('*/api/v1/products/events/event-1/menu', () =>
      HttpResponse.json({
        data: [testMenuItem('cola')],
        pagination: { limit: 100, offset: 0, total: 1, has_more: false },
      }),
    ),
    http.get('*/api/v1/bookings/booking-1', () => HttpResponse.json(booking())),
    http.get('*/api/v1/product-orders', ({ request }) => {
      reads.push(new URL(request.url).search);
      const data = orders();
      return HttpResponse.json({
        data,
        pagination: {
          limit: 20,
          offset: 0,
          total: data.length,
          has_more: false,
        },
      });
    }),
  );
  return reads;
}

const addOns = (name: string) => within(screen.getByRole('region', { name }));

describe('food and drinks on a booking', () => {
  afterEach(() => vi.useRealTimers());

  it('takes an order during the hold and keeps it after the confirm', async () => {
    let booking = testBooking({ status: 'held', hold_seconds_remaining: 600 });
    let orders: Order[] = [];
    const reads = bookingWithAddOns(
      () => booking,
      () => orders,
    );
    server.use(
      http.post('*/api/v1/product-orders', () => {
        orders = [testOrder()];
        return HttpResponse.json(orders[0], { status: 201 });
      }),
      http.post('*/api/v1/bookings/booking-1/confirm', () => {
        booking = testBooking({ status: 'confirmed' });
        return HttpResponse.json(booking);
      }),
    );
    renderApp('/bookings/booking-1');
    const user = userEvent.setup();

    const add = await screen.findByRole('button', { name: 'Add one cola' });
    expect(
      screen
        .getByRole('button', { name: 'Confirm booking' })
        .compareDocumentPosition(add),
    ).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    await user.click(add);
    await user.click(screen.getByRole('button', { name: 'Place order' }));

    expect(
      await screen.findByText('Food and drinks total: $9.00'),
    ).toBeVisible();
    expect(
      screen.queryByRole('button', { name: 'Add one cola' }),
    ).not.toBeInTheDocument();
    await waitFor(() => expect(reads).toHaveLength(2));

    await user.click(screen.getByRole('button', { name: 'Confirm booking' }));

    expect(await screen.findByText('Your booking is confirmed.')).toBeVisible();
    await waitFor(() => expect(reads).toHaveLength(3));
    expect(addOns('Your food and drinks').getByText('Placed')).toBeVisible();
    expect(screen.getByRole('button', { name: 'Cancel order' })).toBeVisible();
    expect(new Set(reads)).toEqual(new Set(['?booking_id=booking-1']));
  });

  it('shows the order the booking already has when the shop refuses a second one', async () => {
    let orders: Order[] = [];
    bookingWithAddOns(
      () => testBooking({ status: 'held', hold_seconds_remaining: 600 }),
      () => orders,
    );
    server.use(
      http.post('*/api/v1/product-orders', () => {
        orders = [testOrder()];
        return HttpResponse.json(
          { error: 'order already exists for booking' },
          { status: 409 },
        );
      }),
    );
    renderApp('/bookings/booking-1');
    const user = userEvent.setup();

    await user.click(
      await screen.findByRole('button', { name: 'Add one cola' }),
    );
    await user.click(screen.getByRole('button', { name: 'Place order' }));

    expect(
      await screen.findByText('Food and drinks total: $9.00'),
    ).toBeVisible();
    expect(
      screen.getByText(
        'This booking already has a food and drinks order. Cancel it to order something else.',
      ),
    ).toBeVisible();
    expect(
      screen.queryByRole('button', { name: 'Add one cola' }),
    ).not.toBeInTheDocument();
  });

  it.each([
    ['shows the order cancelled once the shop releases it', 2],
    ['stops asking after a minute if the order stays placed', Infinity],
  ])('after the hold runs out, %s', async (_, releasedOnRead) => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    let expired = false;
    let readsSinceExpiry = 0;
    bookingWithAddOns(
      () =>
        expired
          ? testBooking({
              status: 'cancelled',
              failure_reason: 'hold_expired',
            })
          : testBooking({ status: 'held', hold_seconds_remaining: 3 }),
      () => {
        readsSinceExpiry += expired ? 1 : 0;
        return readsSinceExpiry >= releasedOnRead
          ? [
              testOrder({
                status: 'cancelled',
                cancel_reason: 'booking_cancelled',
              }),
            ]
          : [testOrder()];
      },
    );
    renderApp('/bookings/booking-1');
    const wait = (milliseconds: number) =>
      act(() => vi.advanceTimersByTimeAsync(milliseconds));
    expect(
      await screen.findByText('Food and drinks total: $9.00'),
    ).toBeVisible();

    expired = true;
    await wait(70_000);
    const readsAfterAMinute = readsSinceExpiry;
    await wait(60_000);

    expect(readsSinceExpiry).toBe(readsAfterAMinute);
    expect(
      screen.queryByRole('button', { name: 'Add one cola' }),
    ).not.toBeInTheDocument();
    const section = addOns('Your food and drinks');
    if (releasedOnRead === 2) {
      expect(readsSinceExpiry).toBe(2);
      expect(
        section.getByText('Cancelled because the booking was cancelled.'),
      ).toBeVisible();
    } else {
      expect(readsSinceExpiry).toBeGreaterThan(10);
      expect(readsSinceExpiry).toBeLessThan(25);
      expect(section.getByText('Placed')).toBeVisible();
    }
  });
});

describe('stars on a held booking', () => {
  afterEach(() => vi.useRealTimers());

  const heldWithPrice = (overrides: Partial<Booking> = {}) =>
    testBooking({
      status: 'held',
      hold_seconds_remaining: 600,
      subtotal_minor: 2000,
      total_minor: 2000,
      discount: null,
      ...overrides,
    });

  function starShop(booking: () => Booking, balance: () => number = () => 35) {
    sessionStore.signIn(testToken());
    eventWithSeats();
    server.use(
      http.get('*/api/v1/membership', () =>
        HttpResponse.json(
          testMembership({
            tier: 'silver',
            balance: balance(),
            max_discount_percent: 15,
          }),
        ),
      ),
      http.get('*/api/v1/bookings/booking-1', () =>
        HttpResponse.json(booking()),
      ),
    );
  }

  it('offers the stars the tier allows, follows a pending discount and lets the buyer remove it', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    let booking = heldWithPrice();
    let balance = 35;
    const sent: unknown[] = [];
    starShop(
      () => booking,
      () => balance,
    );
    server.use(
      http.post('*/api/v1/bookings/booking-1/discount', async ({ request }) => {
        sent.push(await request.json());
        booking = heldWithPrice({ discount: { status: 'pending', stars: 20 } });
        balance = 15;
        return HttpResponse.json(booking, { status: 202 });
      }),
      http.delete('*/api/v1/bookings/booking-1/discount', () => {
        booking = heldWithPrice();
        return HttpResponse.json(booking);
      }),
    );
    renderApp('/bookings/booking-1');
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });

    const choice = await screen.findByRole('combobox', {
      name: 'Stars to spend',
    });
    expect(
      within(choice)
        .getAllByRole('option')
        .map((option) => option.textContent),
    ).toEqual([
      '10 stars (5% off)',
      '20 stars (10% off)',
      '30 stars (15% off)',
    ]);
    await user.selectOptions(choice, '20');
    await user.click(screen.getByRole('button', { name: 'Use stars' }));

    expect(
      await screen.findByText('Applying 20 stars to your booking…'),
    ).toBeVisible();
    expect(sent).toEqual([{ stars: 20 }]);
    expect(
      screen.getByRole('button', { name: 'Confirm booking' }),
    ).toBeDisabled();

    booking = heldWithPrice({
      total_minor: 1800,
      discount: {
        status: 'applied',
        stars: 20,
        percent: 10,
        discount_minor: 200,
      },
    });
    await act(() => vi.advanceTimersByTimeAsync(2_000));

    expect(
      await screen.findByText('Stars discount (20 stars, 10% off)'),
    ).toBeVisible();
    expect(screen.getByText('$18.00')).toBeVisible();
    expect(
      screen.getByRole('button', { name: 'Confirm booking' }),
    ).toBeEnabled();

    await user.click(screen.getByRole('button', { name: 'Remove stars' }));

    const afterRemoval = await screen.findByRole('combobox', {
      name: 'Stars to spend',
    });
    expect(screen.getAllByText('$20.00')).toHaveLength(2);
    expect(within(afterRemoval).getAllByRole('option')).toHaveLength(1);

    balance = 35;
    await act(() => vi.advanceTimersByTimeAsync(2_000));

    await waitFor(() =>
      expect(
        within(
          screen.getByRole('combobox', { name: 'Stars to spend' }),
        ).getAllByRole('option'),
      ).toHaveLength(3),
    );
    expect(screen.getByText('You have 35 stars.')).toBeVisible();
  });

  it('shows the refunded balance as soon as an applied discount is removed', async () => {
    let booking = heldWithPrice({
      total_minor: 1800,
      discount: {
        status: 'applied',
        stars: 20,
        percent: 10,
        discount_minor: 200,
      },
    });
    let balance = 15;
    starShop(
      () => booking,
      () => balance,
    );
    server.use(
      http.delete('*/api/v1/bookings/booking-1/discount', () => {
        booking = heldWithPrice();
        balance = 35;
        return HttpResponse.json(booking);
      }),
    );
    renderApp('/bookings/booking-1');
    const user = userEvent.setup();

    await user.click(
      await screen.findByRole('button', { name: 'Remove stars' }),
    );

    await waitFor(
      () => expect(screen.getByText('You have 35 stars.')).toBeVisible(),
      { timeout: 1_000 },
    );
  });

  it('lets the buyer remove a pending discount and confirm again', async () => {
    let booking = heldWithPrice({ discount: { status: 'pending', stars: 20 } });
    starShop(() => booking);
    server.use(
      http.delete('*/api/v1/bookings/booking-1/discount', () => {
        booking = heldWithPrice();
        return HttpResponse.json(booking);
      }),
    );
    renderApp('/bookings/booking-1');
    const user = userEvent.setup();

    expect(
      await screen.findByText('Applying 20 stars to your booking…'),
    ).toBeVisible();
    expect(
      screen.getByRole('button', { name: 'Confirm booking' }),
    ).toBeDisabled();
    await user.click(screen.getByRole('button', { name: 'Remove stars' }));

    expect(
      await screen.findByRole('combobox', { name: 'Stars to spend' }),
    ).toBeVisible();
    expect(
      screen.queryByText('Applying 20 stars to your booking…'),
    ).not.toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Confirm booking' }),
    ).toBeEnabled();
  });

  it('says why stars were rejected and lets the buyer try again', async () => {
    const booking = heldWithPrice({
      discount: { status: 'rejected', stars: 20, reason: 'tier_limit' },
    });
    starShop(() => booking);
    renderApp('/bookings/booking-1');

    expect(
      await screen.findByText(
        'Your stars were not applied. That is more stars than your tier can spend on one booking.',
      ),
    ).toBeVisible();
    expect(
      await screen.findByRole('button', { name: 'Use stars' }),
    ).toBeEnabled();
  });
});
