import { act, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw/http';
import { useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { renderWithClient } from '@/shared/testing/renderWithClient';
import { server } from '@/shared/testing/server';
import { testMenuItem } from '../testing/menu';
import { testOrder } from '../testing/order';
import { OrderComposer } from './OrderComposer';

const conflict = (error: string) => () =>
  HttpResponse.json({ error }, { status: 409 });
const placed = () => HttpResponse.json(testOrder(), { status: 201 });

function shop(...answers: (() => Response)[]) {
  const seen = { orders: [] as unknown[], menus: 0 };
  server.use(
    http.get('*/api/v1/products/events/event-1/menu', () => {
      seen.menus += 1;
      return HttpResponse.json({
        data: [testMenuItem('cola')],
        pagination: { limit: 100, offset: 0, total: 1, has_more: false },
      });
    }),
    http.post('*/api/v1/product-orders', async ({ request }) => {
      const answer = answers[Math.min(seen.orders.length, answers.length - 1)];
      seen.orders.push(await request.json());
      return answer?.();
    }),
  );
  return seen;
}

type BookingStatus = 'held' | 'confirmed';

function Booking({
  status,
  onOrdered,
  onUnknownOutcome,
}: {
  status: BookingStatus;
  onOrdered: () => void;
  onUnknownOutcome: () => void;
}) {
  const [bookingStatus, setBookingStatus] = useState(status);
  return (
    <>
      <button type="button" onClick={() => setBookingStatus('confirmed')}>
        The booking is confirmed
      </button>
      <OrderComposer
        bookingId="booking-1"
        eventId="event-1"
        bookingStatus={bookingStatus}
        onOrdered={onOrdered}
        onUnknownOutcome={onUnknownOutcome}
      />
    </>
  );
}

async function orderTwoColas(status: BookingStatus = 'confirmed') {
  const onOrdered = vi.fn();
  const onUnknownOutcome = vi.fn();
  renderWithClient(
    <Booking
      status={status}
      onOrdered={onOrdered}
      onUnknownOutcome={onUnknownOutcome}
    />,
  );
  const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
  const add = await screen.findByRole('button', { name: 'Add one cola' });
  await user.click(add);
  await user.click(add);
  await user.dblClick(screen.getByRole('button', { name: 'Place order' }));
  return { user, onOrdered, onUnknownOutcome };
}

const wait = (milliseconds: number) =>
  act(() => vi.advanceTimersByTimeAsync(milliseconds));

const CATCHING_UP =
  'The shop has not caught up with your booking yet. Try again in a moment.';

describe('OrderComposer', () => {
  beforeEach(() => vi.useFakeTimers({ shouldAdvanceTime: true }));
  afterEach(() => vi.useRealTimers());

  it('keeps trying while the shop catches up, even once the hold is confirmed', async () => {
    const seen = shop(
      conflict('booking not confirmed'),
      conflict('booking hold expired'),
      placed,
    );
    const { user, onOrdered } = await orderTwoColas('held');

    await user.click(
      screen.getByRole('button', { name: 'The booking is confirmed' }),
    );
    await wait(5_000);

    expect(onOrdered).toHaveBeenCalledOnce();
    expect(seen.orders).toHaveLength(3);
    expect(seen.orders[0]).toEqual({
      booking_id: 'booking-1',
      items: [{ product_id: 'cola', quantity: 2 }],
    });
  });

  it.each([
    ['held', 'booking not confirmed', 5, CATCHING_UP],
    ['confirmed', 'booking hold expired', 5, CATCHING_UP],
    [
      'held',
      'booking hold expired',
      1,
      'Your seat hold has expired, so food and drinks can no longer be added.',
    ],
    [
      'held',
      'order already exists for booking',
      1,
      'This booking already has a food and drinks order. Cancel it to order something else.',
    ],
  ] as const)(
    'on a %s booking refused with "%s" asks %i times and says why',
    async (status, refusal, times, message) => {
      const seen = shop(conflict(refusal));
      await orderTwoColas(status);

      await wait(500);
      const working = screen.queryByRole('button', { name: 'Placing order…' });
      expect(working !== null).toBe(times > 1);
      await wait(60_000);

      expect(screen.getByText(message)).toBeVisible();
      expect(seen.orders).toHaveLength(times);
    },
  );

  it('explains short stock, refreshes the menu and does not resend', async () => {
    const seen = shop(conflict('insufficient stock'));
    await orderTwoColas();

    await wait(60_000);

    expect(screen.getByText(/not enough stock/)).toBeVisible();
    expect(seen.orders).toHaveLength(1);
    expect(seen.menus).toBe(2);

    await userEvent
      .setup({ advanceTimers: vi.advanceTimersByTime })
      .click(screen.getByRole('button', { name: 'Remove one cola' }));
    expect(screen.queryByText(/not enough stock/)).not.toBeInTheDocument();
  });

  it('keeps hidden items in the total while a category is shown', async () => {
    server.use(
      http.get('*/api/v1/products/events/event-1/menu', () => {
        const cola = testMenuItem('cola');
        const pie = testMenuItem('pie');
        return HttpResponse.json({
          data: [
            cola,
            { ...pie, product: { ...pie.product, category: 'food' } },
          ],
          pagination: { limit: 100, offset: 0, total: 2, has_more: false },
        });
      }),
    );
    renderWithClient(
      <OrderComposer
        bookingId="booking-1"
        eventId="event-1"
        bookingStatus="held"
        onUnknownOutcome={vi.fn()}
      />,
    );
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });

    await user.click(
      await screen.findByRole('button', { name: 'Add one cola' }),
    );
    await user.click(screen.getByRole('radio', { name: 'Food' }));
    await user.click(screen.getByRole('button', { name: 'Add one pie' }));

    expect(
      screen.queryByRole('button', { name: 'Add one cola' }),
    ).not.toBeInTheDocument();
    expect(screen.getByText('Order total: $9.00')).toBeVisible();
  });

  it('never resends when it cannot know the outcome', async () => {
    const seen = shop(() => new HttpResponse(null, { status: 502 }));
    const { onUnknownOutcome } = await orderTwoColas();

    await wait(60_000);

    expect(onUnknownOutcome).toHaveBeenCalledOnce();
    expect(seen.orders).toHaveLength(1);
  });
});
