import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw/http';
import { describe, expect, it } from 'vitest';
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
          starts_at: '2027-01-01T19:00:00Z',
          ends_at: '2027-01-01T21:00:00Z',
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
});
