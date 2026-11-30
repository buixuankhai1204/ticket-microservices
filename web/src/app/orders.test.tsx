import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw/http';
import { describe, expect, it } from 'vitest';
import { testOrder } from '@/features/addons/testing/order';
import { sessionStore } from '@/shared/session/sessionStore';
import { server } from '@/shared/testing/server';
import { testToken } from '@/shared/testing/token';
import { renderApp } from './testing/renderApp';

describe('my orders', () => {
  it('opens an order, cancels it and shows why it is cancelled', async () => {
    sessionStore.signIn(testToken());
    let order = testOrder();
    server.use(
      http.get('*/api/v1/product-orders', () =>
        HttpResponse.json({
          data: [order],
          pagination: { limit: 20, offset: 0, total: 1, has_more: false },
        }),
      ),
      http.get('*/api/v1/product-orders/order-1', () =>
        HttpResponse.json(order),
      ),
      http.delete('*/api/v1/product-orders/order-1', () => {
        order = testOrder({
          status: 'cancelled',
          cancel_reason: 'customer_cancelled',
        });
        return HttpResponse.json(order);
      }),
      http.get('*/api/v1/product-orders/order-2', () =>
        HttpResponse.json(
          testOrder({
            id: 'order-2',
            status: 'cancelled',
            cancel_reason: 'booking_cancelled',
          }),
        ),
      ),
      http.get('*/api/v1/events/event-1', () =>
        HttpResponse.json({ error: 'not found' }, { status: 404 }),
      ),
    );
    const { router } = renderApp('/orders');
    const user = userEvent.setup();

    await user.click(await screen.findByRole('link', { name: /^View order/ }));
    await user.click(
      await screen.findByRole('button', { name: 'Cancel order' }),
    );
    await user.click(screen.getByRole('button', { name: 'Yes, cancel it' }));

    expect(await screen.findByText('You cancelled this order.')).toBeVisible();
    expect(
      screen.queryByRole('button', { name: 'Cancel order' }),
    ).not.toBeInTheDocument();

    await router.navigate('/orders/order-2');
    expect(
      await screen.findByText('Cancelled because the booking was cancelled.'),
    ).toBeVisible();
  });
});
