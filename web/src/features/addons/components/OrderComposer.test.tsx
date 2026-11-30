import { act, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw/http';
import { MemoryRouter } from 'react-router';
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

async function orderTwoColas() {
  const onUnknownOutcome = vi.fn();
  renderWithClient(
    <MemoryRouter>
      <OrderComposer
        bookingId="booking-1"
        eventId="event-1"
        onUnknownOutcome={onUnknownOutcome}
      />
    </MemoryRouter>,
  );
  const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
  const add = await screen.findByRole('button', { name: 'Add one cola' });
  await user.click(add);
  await user.click(add);
  await user.dblClick(screen.getByRole('button', { name: 'Place order' }));
  return { onUnknownOutcome };
}

const wait = (milliseconds: number) =>
  act(() => vi.advanceTimersByTimeAsync(milliseconds));

describe('OrderComposer', () => {
  beforeEach(() => vi.useFakeTimers({ shouldAdvanceTime: true }));
  afterEach(() => vi.useRealTimers());

  it('waits for the shop to learn of the confirmation', async () => {
    const seen = shop(
      conflict('booking not confirmed'),
      conflict('booking not confirmed'),
      placed,
    );
    await orderTwoColas();

    await wait(5_000);

    expect(
      await screen.findByRole('link', { name: 'View order' }),
    ).toHaveAttribute('href', '/orders/order-1');
    expect(screen.getByText(/Order placed for \$9\.00\./)).toBeVisible();
    expect(seen.orders).toHaveLength(3);
    expect(seen.orders[0]).toEqual({
      booking_id: 'booking-1',
      items: [{ product_id: 'cola', quantity: 2 }],
    });
  });

  it('gives up waiting after a few tries', async () => {
    const seen = shop(conflict('booking not confirmed'));
    await orderTwoColas();

    await wait(60_000);

    expect(
      screen.getByText(/has not received your confirmation/),
    ).toBeVisible();
    expect(seen.orders).toHaveLength(5);
  });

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
      <MemoryRouter>
        <OrderComposer
          bookingId="booking-1"
          eventId="event-1"
          onUnknownOutcome={vi.fn()}
        />
      </MemoryRouter>,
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
