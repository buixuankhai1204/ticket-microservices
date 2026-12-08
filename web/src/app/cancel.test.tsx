import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw/http';
import { describe, expect, it } from 'vitest';
import { bookingKeys } from '@/features/bookings/api/bookings';
import { testBooking } from '@/features/bookings/testing/booking';
import { testSeat } from '@/features/seats/testing/seat';
import { sessionStore } from '@/shared/session/sessionStore';
import { server } from '@/shared/testing/server';
import { testToken } from '@/shared/testing/token';
import { emptyMenu } from './testing/emptyMenu';
import { noOrders } from './testing/noOrders';
import { renderApp } from './testing/renderApp';

describe('cancelling a booking', () => {
  it('asks first, then updates the page, the list and the seats', async () => {
    sessionStore.signIn(testToken());
    let seatRequests = 0;
    let cancellations = 0;
    server.use(
      emptyMenu(),
      noOrders(),
      http.get('*/api/v1/bookings/booking-1', () =>
        HttpResponse.json(
          testBooking({ status: 'confirmed', seat_ids: ['A 1 2'] }),
        ),
      ),
      http.post('*/api/v1/bookings/booking-1/cancel', () => {
        cancellations += 1;
        return HttpResponse.json(
          testBooking({
            status: 'cancelled',
            failure_reason: 'user_cancelled',
            seat_ids: ['A 1 2'],
          }),
        );
      }),
      http.get('*/api/v1/events/event-1', () =>
        HttpResponse.json({ error: 'not found' }, { status: 404 }),
      ),
      http.get('*/api/v1/events/event-1/seats', ({ request }) => {
        seatRequests += 1;
        expect(new URL(request.url).searchParams.get('ids')).toBe('A 1 2');
        return HttpResponse.json({
          data: [testSeat('A 1 2')],
          pagination: { limit: 100, offset: 0, total: 1, has_more: false },
        });
      }),
    );
    const { client } = renderApp('/bookings/booking-1');
    client.setQueryData([...bookingKeys.lists, 0], { data: [] });
    const user = userEvent.setup();
    expect(await screen.findByText('A, row 1, seat 2')).toBeVisible();
    expect(screen.getByText('Total: $50.00')).toBeVisible();

    await user.click(screen.getByRole('button', { name: 'Cancel booking' }));
    const dialog = within(screen.getByRole('dialog'));
    expect(dialog.getByText(/add-on orders.*cancelled too/)).toBeVisible();
    await user.click(dialog.getByRole('button', { name: 'Keep booking' }));
    expect(cancellations).toBe(0);
    await waitFor(() =>
      expect(
        screen.getByRole('button', { name: 'Cancel booking' }),
      ).toHaveFocus(),
    );

    await user.click(screen.getByRole('button', { name: 'Cancel booking' }));
    await user.click(screen.getByRole('button', { name: 'Yes, cancel it' }));

    expect(
      await screen.findByText('You cancelled this booking.'),
    ).toBeVisible();
    expect(
      screen.queryByRole('button', { name: 'Cancel booking' }),
    ).not.toBeInTheDocument();
    expect(cancellations).toBe(1);
    await waitFor(() => expect(screen.getByRole('main')).toHaveFocus());
    expect(seatRequests).toBe(2);
    expect(client.getQueryState([...bookingKeys.lists, 0])?.isInvalidated).toBe(
      true,
    );
  });

  it('reads the booking again when it cannot tell whether it was cancelled', async () => {
    sessionStore.signIn(testToken());
    let cancelled = false;
    server.use(
      emptyMenu(),
      noOrders(),
      http.get('*/api/v1/bookings/booking-1', () =>
        HttpResponse.json(
          testBooking({
            status: cancelled ? 'cancelled' : 'confirmed',
            failure_reason: cancelled ? 'user_cancelled' : null,
          }),
        ),
      ),
      http.post('*/api/v1/bookings/booking-1/cancel', () => {
        cancelled = true;
        return new HttpResponse(null, { status: 502 });
      }),
      http.get('*/api/v1/events/event-1', () =>
        HttpResponse.json({ error: 'not found' }, { status: 404 }),
      ),
      http.get('*/api/v1/events/event-1/seats', () =>
        HttpResponse.json({
          data: [testSeat('A 1 1')],
          pagination: { limit: 100, offset: 0, total: 1, has_more: false },
        }),
      ),
    );
    renderApp('/bookings/booking-1');
    const user = userEvent.setup();

    await user.click(
      await screen.findByRole('button', { name: 'Cancel booking' }),
    );
    await user.click(screen.getByRole('button', { name: 'Yes, cancel it' }));

    expect(
      await screen.findByText('You cancelled this booking.'),
    ).toBeVisible();
  });
});
