import { act, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw/http';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderWithClient } from '@/shared/testing/renderWithClient';
import { server } from '@/shared/testing/server';
import { testBooking } from '../testing/booking';
import { FollowedBooking } from './FollowedBooking';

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
      const onSettled = vi.fn();
      const calls = answerWith(
        testBooking(),
        testBooking({ status, failure_reason: reason }),
      );
      renderWithClient(
        <FollowedBooking bookingId="booking-1" onSettled={onSettled} />,
      );
      expect(await screen.findByText('Reserving your seats…')).toBeVisible();

      await wait(2_000);
      expect(await screen.findByText(message)).toBeVisible();
      await wait(30_000);

      expect(calls.count).toBe(2);
      expect(onSettled).toHaveBeenCalledOnce();
    },
  );

  it('stops asking after three minutes and starts again on request', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const calls = answerWith(testBooking());
    renderWithClient(<FollowedBooking bookingId="booking-1" />);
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
});
