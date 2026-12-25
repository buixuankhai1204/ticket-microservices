import { act, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw/http';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderWithClient } from '@/shared/testing/renderWithClient';
import { server } from '@/shared/testing/server';
import { paymentPage, testPayment } from '../testing/payment';
import { WAIT_FOR_PAYABLE_MS } from '../api/usePaymentAttempts';
import { PaymentMethods } from './PaymentMethods';

function listing(...answers: ReturnType<typeof paymentPage>[]) {
  const calls = { count: 0 };
  server.use(
    http.get('*/api/v1/payments', () => {
      const answer = answers[Math.min(calls.count, answers.length - 1)];
      calls.count += 1;
      return HttpResponse.json(answer);
    }),
  );
  return calls;
}

const wait = (milliseconds: number) =>
  act(() => vi.advanceTimersByTimeAsync(milliseconds));

describe('PaymentMethods', () => {
  afterEach(() => vi.useRealTimers());

  it('waits for the payable attempt, then offers VNPay and Card', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const calls = listing(paymentPage(), paymentPage(testPayment()));
    renderWithClient(
      <PaymentMethods bookingId="booking-1" holdExpired={false} />,
    );

    expect(await screen.findByText('Preparing your payment')).toBeVisible();
    await wait(1_100);

    expect(await screen.findByRole('button', { name: 'VNPay' })).toBeEnabled();
    expect(screen.getByRole('button', { name: 'Card' })).toBeEnabled();
    expect(calls.count).toBe(2);
  });

  it('gives up after ten seconds and checks again on request', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    listing(paymentPage());
    renderWithClient(
      <PaymentMethods bookingId="booking-1" holdExpired={false} />,
    );
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });

    await wait(WAIT_FOR_PAYABLE_MS + 500);
    expect(
      await screen.findByText(/taking longer than expected/),
    ).toBeVisible();

    server.use(
      http.get('*/api/v1/payments', () =>
        HttpResponse.json(paymentPage(testPayment())),
      ),
    );
    await user.click(screen.getByRole('button', { name: 'Check again' }));
    expect(await screen.findByRole('button', { name: 'VNPay' })).toBeVisible();
  });

  it.each([
    ['failed', 'provider_failed', /did not go through/],
    ['expired', 'provider_expired', /expired before the payment/],
    ['cancelled', 'superseded', /started another one/],
  ] as const)(
    'shows why a %s attempt ended and offers to pay again',
    async (status, reason, message) => {
      listing(
        paymentPage(
          testPayment({ status, failure_reason: reason, attempt: 1 }),
        ),
      );
      renderWithClient(
        <PaymentMethods bookingId="booking-1" holdExpired={false} />,
      );

      expect(await screen.findByText(message)).toBeVisible();
      expect(screen.getByText('Pay again with')).toBeVisible();
      expect(screen.getByRole('button', { name: 'Card' })).toBeEnabled();
    },
  );

  it('does not let the customer pay once the hold has expired', async () => {
    listing(paymentPage(testPayment({ status: 'failed' })));
    renderWithClient(<PaymentMethods bookingId="booking-1" holdExpired />);

    expect(await screen.findByRole('button', { name: 'VNPay' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Card' })).toBeDisabled();
    expect(screen.getByText(/seat hold has expired/)).toBeVisible();
    expect(screen.queryByText(/did not go through/)).toBeNull();
  });

  it('sends the chosen method once and redirects to the provider', async () => {
    listing(paymentPage(testPayment()));
    const posts: unknown[] = [];
    server.use(
      http.post('*/api/v1/payments', async ({ request }) => {
        posts.push(await request.json());
        return HttpResponse.json(
          testPayment({
            status: 'pending',
            method: 'vnpay',
            redirect_url: 'https://pay.example/session',
          }),
          { status: 201 },
        );
      }),
    );
    const redirect = vi.fn();
    renderWithClient(
      <PaymentMethods
        bookingId="booking-1"
        holdExpired={false}
        redirect={redirect}
      />,
    );
    const user = userEvent.setup();

    const button = await screen.findByRole('button', { name: 'VNPay' });
    await user.dblClick(button);

    await waitFor(() =>
      expect(redirect).toHaveBeenCalledWith('https://pay.example/session'),
    );
    expect(posts).toEqual([{ booking_id: 'booking-1', method: 'vnpay' }]);
  });

  it('says the booking cannot be paid when the provider refuses with a conflict', async () => {
    listing(paymentPage(testPayment()));
    server.use(
      http.post('*/api/v1/payments', () =>
        HttpResponse.json({ error: 'hold expired' }, { status: 409 }),
      ),
    );
    renderWithClient(
      <PaymentMethods bookingId="booking-1" holdExpired={false} />,
    );
    const user = userEvent.setup();

    await user.click(await screen.findByRole('button', { name: 'Card' }));

    expect(await screen.findByText(/can no longer be paid/)).toBeVisible();
    expect(screen.getByRole('button', { name: 'Card' })).toBeEnabled();
  });

  it('says the provider is not answering on a 502 and lets the customer try again', async () => {
    listing(paymentPage(testPayment()));
    server.use(
      http.post('*/api/v1/payments', () =>
        HttpResponse.json({ error: 'bad gateway' }, { status: 502 }),
      ),
    );
    renderWithClient(
      <PaymentMethods bookingId="booking-1" holdExpired={false} />,
    );
    const user = userEvent.setup();

    await user.click(await screen.findByRole('button', { name: 'VNPay' }));

    expect(
      await screen.findByText(/payment provider is not answering/),
    ).toBeVisible();
    expect(screen.getByRole('button', { name: 'VNPay' })).toBeEnabled();
    expect(screen.getByRole('button', { name: 'Card' })).toBeEnabled();
  });

  it('shows an error with a retry when the attempts cannot be read', async () => {
    server.use(
      http.get('*/api/v1/payments', () =>
        HttpResponse.json({ error: 'boom' }, { status: 500 }),
      ),
    );
    renderWithClient(
      <PaymentMethods bookingId="booking-1" holdExpired={false} />,
    );
    const user = userEvent.setup();

    expect(await screen.findByRole('alert')).toBeVisible();
    server.use(
      http.get('*/api/v1/payments', () =>
        HttpResponse.json(paymentPage(testPayment())),
      ),
    );
    await user.click(screen.getByRole('button', { name: 'Try again' }));

    expect(await screen.findByRole('button', { name: 'VNPay' })).toBeVisible();
  });

  it('shows the expiry while it is still waiting for the attempt', async () => {
    listing(paymentPage());
    renderWithClient(<PaymentMethods bookingId="booking-1" holdExpired />);

    expect(await screen.findByText('Preparing your payment')).toBeVisible();
    expect(screen.getByText(/seat hold has expired/)).toBeVisible();
  });
});
