import { act, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw/http';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderWithClient } from '@/shared/testing/renderWithClient';
import { server } from '@/shared/testing/server';
import type { Booking } from '../api/bookings';
import { testBooking } from '../testing/booking';
import { ConfirmBooking } from './ConfirmBooking';
import { FollowedBooking } from './FollowedBooking';
import { HoldCountdown } from './HoldCountdown';

const heldView =
  (onStatusChange?: (booking: Booking) => void) =>
  (booking: Booking, receivedAt: number) => (
    <>
      <HoldCountdown booking={booking} receivedAt={receivedAt} />
      <ConfirmBooking
        booking={booking}
        receivedAt={receivedAt}
        onStatusChange={onStatusChange}
      />
    </>
  );

function answerWith(...answers: ReturnType<typeof testBooking>[]) {
  const calls = { count: 0 };
  server.use(
    http.get('*/api/v1/bookings/booking-1', () => {
      const answer = answers[Math.min(calls.count, answers.length - 1)];
      calls.count += 1;
      return HttpResponse.json(answer);
    }),
  );
  return calls;
}

const wait = (milliseconds: number) =>
  act(() => vi.advanceTimersByTimeAsync(milliseconds));

describe('FollowedBooking', () => {
  afterEach(() => vi.useRealTimers());

  it.each([
    ['confirmed', null, 'Your booking is confirmed.'],
    [
      'cancelled',
      'seat_unavailable',
      'Someone else took one of the seats first.',
    ],
  ] as const)(
    'follows a pending booking until it is %s',
    async (status, reason, message) => {
      vi.useFakeTimers({ shouldAdvanceTime: true });
      const onStatusChange = vi.fn();
      const calls = answerWith(
        testBooking(),
        testBooking({ status, failure_reason: reason }),
      );
      renderWithClient(
        <FollowedBooking
          bookingId="booking-1"
          onStatusChange={onStatusChange}
          renderHeld={heldView(onStatusChange)}
        />,
      );
      expect(await screen.findByText('Reserving your seats…')).toBeVisible();

      await wait(2_000);
      expect(await screen.findByText(message)).toBeVisible();
      await wait(30_000);

      expect(calls.count).toBe(2);
      expect(onStatusChange).toHaveBeenCalledOnce();
    },
  );

  it('stops asking after three minutes and starts again on request', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const calls = answerWith(testBooking());
    renderWithClient(
      <FollowedBooking bookingId="booking-1" renderHeld={heldView()} />,
    );
    await screen.findByText('Reserving your seats…');

    await wait(181_000);
    expect(screen.getByText(/taking longer than usual/)).toBeVisible();
    const askedWhileFollowing = calls.count;
    expect(askedWhileFollowing).toBeGreaterThan(30);
    expect(askedWhileFollowing).toBeLessThan(50);
    await wait(60_000);
    expect(calls.count).toBe(askedWhileFollowing);

    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    await user.click(screen.getByRole('button', { name: 'Check again' }));
    await wait(11_000);

    expect(calls.count).toBeGreaterThan(askedWhileFollowing + 1);
  });

  it('counts a hold down and confirms the booking', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const onStatusChange = vi.fn();
    const expiresAt = Date.now() + 600_000;
    server.use(
      http.get('*/api/v1/bookings/booking-1', () =>
        HttpResponse.json(
          testBooking({
            status: 'held',
            hold_seconds_remaining: Math.floor(
              (expiresAt - Date.now()) / 1_000,
            ),
          }),
        ),
      ),
      http.post('*/api/v1/bookings/booking-1/confirm', () =>
        HttpResponse.json(testBooking({ status: 'confirmed' })),
      ),
    );
    renderWithClient(
      <FollowedBooking
        bookingId="booking-1"
        onStatusChange={onStatusChange}
        renderHeld={heldView(onStatusChange)}
      />,
    );
    expect(await screen.findByRole('timer')).toHaveTextContent(
      /^(10:00|9:59)$/,
    );

    await wait(61_000);
    expect(screen.getByRole('timer')).toHaveTextContent(/^8:5\d$/);
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    await user.click(screen.getByRole('button', { name: 'Confirm booking' }));

    expect(await screen.findByText('Your booking is confirmed.')).toBeVisible();
    expect(onStatusChange).toHaveBeenCalledOnce();
  });

  it('closes an expired hold and follows it until the booking is cancelled', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    answerWith(
      testBooking({ status: 'held', hold_seconds_remaining: 3 }),
      testBooking({ status: 'cancelled', failure_reason: 'hold_expired' }),
    );
    renderWithClient(
      <FollowedBooking bookingId="booking-1" renderHeld={heldView()} />,
    );
    await screen.findByRole('timer');

    await wait(3_500);
    expect(screen.getByText(/seat hold has expired/)).toBeVisible();
    expect(
      screen.getByRole('button', { name: 'Confirm booking' }),
    ).toBeDisabled();
    expect(screen.queryByRole('timer')).not.toBeInTheDocument();

    await wait(5_000);
    expect(await screen.findByText(/hold ran out/)).toBeVisible();
  });
});
