import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw/http';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { Booking } from '@/features/bookings/api/bookings';
import { testBooking } from '@/features/bookings/testing/booking';
import { rememberPayment } from '@/features/payments/model/pending';
import { paymentPage, testPayment } from '@/features/payments/testing/payment';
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
    seat_ids: ['A 1 1'],
    subtotal_minor: 10_000,
    total_minor: 10_000,
    ...overrides,
  });

function serve(booking: Booking, payment = testPayment()) {
  sessionStore.signIn(testToken());
  server.use(
    emptyMenu(),
    noOrders(),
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
        data: [testSeat('A 1 1')],
        pagination: { limit: 100, offset: 0, total: 1, has_more: false },
      }),
    ),
    http.get('*/api/v1/bookings/booking-1', () => HttpResponse.json(booking)),
    http.get('*/api/v1/payments/payment-1', () => HttpResponse.json(payment)),
    http.get('*/api/v1/payments', () =>
      HttpResponse.json(paymentPage(payment)),
    ),
  );
}

describe('the review step', () => {
  it('offers payment instead of the confirm button when payment is required', async () => {
    serve(held({ payment_required: true }));
    const checkouts: string[] = [];
    server.use(
      http.post('*/api/v1/bookings/booking-1/checkout', () => {
        checkouts.push('booking-1');
        return HttpResponse.json(held({ payment_required: true }), {
          status: 202,
        });
      }),
    );
    renderApp('/bookings/booking-1');
    const user = userEvent.setup();

    await user.click(
      await screen.findByRole('button', { name: 'Skip food and drinks' }),
    );
    expect(
      screen.queryByRole('button', { name: 'Confirm booking' }),
    ).toBeNull();
    await user.click(await screen.findByRole('button', { name: /^Pay / }));

    expect(await screen.findByRole('button', { name: 'VNPay' })).toBeVisible();
    expect(screen.getByRole('button', { name: 'Card' })).toBeVisible();
    expect(checkouts).toHaveLength(1);
  });

  it.each([[false], [undefined]])(
    'keeps the confirm button when payment_required is %s',
    async (flag) => {
      serve(held({ payment_required: flag }));
      renderApp('/bookings/booking-1');
      const user = userEvent.setup();

      await user.click(
        await screen.findByRole('button', { name: 'Skip food and drinks' }),
      );

      expect(
        await screen.findByRole('button', { name: 'Confirm booking' }),
      ).toBeVisible();
      expect(screen.queryByRole('button', { name: /^Pay / })).toBeNull();
    },
  );

  it('explains a refused checkout', async () => {
    serve(held({ payment_required: true }));
    server.use(
      http.post('*/api/v1/bookings/booking-1/checkout', () =>
        HttpResponse.json({ error: 'discount pending' }, { status: 409 }),
      ),
    );
    renderApp('/bookings/booking-1');
    const user = userEvent.setup();

    await user.click(
      await screen.findByRole('button', { name: 'Skip food and drinks' }),
    );
    await user.click(await screen.findByRole('button', { name: /^Pay / }));

    expect(
      await screen.findByText(/stars are still being applied/),
    ).toBeVisible();
    expect(screen.getByRole('button', { name: /^Pay / })).toBeEnabled();
  });
});

describe('the payment return page', () => {
  beforeEach(() => {
    rememberPayment({ bookingId: 'booking-1', paymentId: 'payment-1' });
  });
  afterEach(() => sessionStorage.clear());

  it('shows the ticket once the booking is confirmed', async () => {
    serve(
      held({ status: 'confirmed', hold_seconds_remaining: null }),
      testPayment({ status: 'succeeded' }),
    );
    renderApp('/payments/return');

    expect(await screen.findByText(/Your booking is confirmed/)).toBeVisible();
    expect(screen.getByRole('region', { name: 'Ticket' })).toBeVisible();
  });

  it('shows a loading state while it checks', async () => {
    serve(held());
    renderApp('/payments/return');

    expect(await screen.findByText('Checking your payment')).toBeVisible();
    expect(
      await screen.findByText('Waiting for the payment provider'),
    ).toBeVisible();
  });

  it('keeps following a payment that succeeded until the booking is confirmed', async () => {
    serve(held(), testPayment({ status: 'succeeded' }));
    renderApp('/payments/return');

    expect(
      await screen.findByText('Payment received. Confirming your booking'),
    ).toBeVisible();
  });

  it('shows the reason a payment failed and offers to pay again', async () => {
    serve(
      held(),
      testPayment({ status: 'failed', failure_reason: 'provider_failed' }),
    );
    renderApp('/payments/return');

    expect(await screen.findByText(/did not go through/)).toBeVisible();
    expect(await screen.findByRole('button', { name: 'VNPay' })).toBeEnabled();
  });

  it('shows the expiry and no way to pay when the hold ran out', async () => {
    serve(
      held({ status: 'cancelled', failure_reason: 'hold_expired' }),
      testPayment({ status: 'failed' }),
    );
    renderApp('/payments/return');

    expect(await screen.findByText(/seat hold ran out/)).toBeVisible();
    expect(screen.queryByRole('button', { name: 'VNPay' })).toBeNull();
    expect(
      screen.getByRole('link', { name: 'Choose seats again' }),
    ).toBeVisible();
  });

  it('shows the expiry and no way to pay when a held booking has run out of time', async () => {
    serve(
      held({ hold_seconds_remaining: 0 }),
      testPayment({ status: 'failed', failure_reason: 'provider_failed' }),
    );
    renderApp('/payments/return');

    expect(await screen.findByText(/seat hold has expired/)).toBeVisible();
    expect(await screen.findByRole('button', { name: 'VNPay' })).toBeDisabled();
  });

  it('promises a refund when the money arrived after the hold ran out', async () => {
    serve(
      held({ status: 'cancelled', failure_reason: 'hold_expired' }),
      testPayment({ status: 'succeeded' }),
    );
    renderApp('/payments/return');

    expect(await screen.findByText(/will be refunded/)).toBeVisible();
  });

  it('has nothing to show without a remembered payment', async () => {
    sessionStorage.clear();
    serve(held());
    renderApp('/payments/return');

    expect(await screen.findByText('No payment to show')).toBeVisible();
  });
});
