import { act, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw/http';
import { describe, expect, it, onTestFinished, vi } from 'vitest';
import { PENDING_REFRESH_MS } from '@/features/bookings/api/useBookingList';
import { bookingKeys } from '@/features/bookings/api/bookings';
import { testBooking } from '@/features/bookings/testing/booking';
import { sessionStore } from '@/shared/session/sessionStore';
import { server } from '@/shared/testing/server';
import { testToken } from '@/shared/testing/token';
import { renderApp } from './testing/renderApp';

describe('my bookings', () => {
  it('pages through bookings and asks for each event once', async () => {
    sessionStore.signIn(testToken());
    const eventsAsked: string[] = [];
    server.use(
      http.get('*/api/v1/bookings', ({ request }) => {
        const offset = Number(new URL(request.url).searchParams.get('offset'));
        return HttpResponse.json({
          data: [1, 2].map((index) =>
            testBooking({
              id: `booking-${offset + index}`,
              status: 'confirmed',
            }),
          ),
          pagination: {
            limit: 20,
            offset,
            total: 22,
            has_more: offset === 0,
          },
        });
      }),
      http.get('*/api/v1/events/:id', ({ params }) => {
        eventsAsked.push(String(params.id));
        return HttpResponse.json({
          id: params.id,
          name: 'Opening night',
          description: '',
          venue: 'Hall',
          starts_at: '2099-01-01T19:00:00Z',
          ends_at: '2099-01-01T21:00:00Z',
        });
      }),
    );
    const { router } = renderApp('/bookings');
    const user = userEvent.setup();
    const links = () =>
      screen
        .getAllByRole('link', { name: /^View booking/ })
        .map((link) => link.getAttribute('href'));

    expect(await screen.findAllByText('Opening night')).toHaveLength(2);
    expect(links()).toEqual(['/bookings/booking-1', '/bookings/booking-2']);

    await user.click(screen.getByRole('button', { name: 'Next' }));
    expect(await screen.findByText('21–22 of 22')).toBeVisible();

    expect(links()).toEqual(['/bookings/booking-21', '/bookings/booking-22']);
    expect(router.state.location.search).toBe('?offset=20');
    expect(eventsAsked).toEqual(['event-1']);
  });

  it('follows pending bookings and keeps the rows when a refresh fails', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    onTestFinished(() => void vi.useRealTimers());
    sessionStore.signIn(testToken());
    let requests = 0;
    let eventRequests = 0;
    server.use(
      http.get('*/api/v1/bookings', () => {
        requests += 1;
        if (requests === 3) {
          return new HttpResponse(null, { status: 503 });
        }
        return HttpResponse.json({
          data: [
            testBooking({ status: requests === 1 ? 'pending' : 'confirmed' }),
          ],
          pagination: { limit: 20, offset: 0, total: 1, has_more: false },
        });
      }),
      http.get('*/api/v1/events/event-1', () => {
        eventRequests += 1;
        return HttpResponse.json({ error: 'boom' }, { status: 500 });
      }),
    );
    const { client } = renderApp('/bookings');

    expect(await screen.findByText('Pending')).toBeVisible();
    expect(
      await screen.findByRole('heading', { name: 'Event details unavailable' }),
    ).toBeVisible();
    expect(await screen.findByText('Event name unavailable')).toBeVisible();
    await act(() => vi.advanceTimersByTimeAsync(PENDING_REFRESH_MS));
    expect(await screen.findByText('Confirmed')).toBeVisible();
    await act(() => vi.advanceTimersByTimeAsync(PENDING_REFRESH_MS * 3));
    expect(requests).toBe(2);
    expect(eventRequests).toBeLessThanOrEqual(2);

    await act(() => client.refetchQueries({ queryKey: bookingKeys.lists }));

    expect(
      await screen.findByText(/Your bookings could not be refreshed/),
    ).toBeVisible();
    expect(screen.getByText('Confirmed')).toBeVisible();
  });
});
