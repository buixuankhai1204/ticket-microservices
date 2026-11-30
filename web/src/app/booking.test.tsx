import { act, screen, waitFor } from '@testing-library/react';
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
import { renderApp } from './testing/renderApp';

function eventWithSeats() {
  server.use(
    emptyMenu(),
    http.get('*/api/v1/events/event-1', () =>
      HttpResponse.json({
        id: 'event-1',
        name: 'Opening night',
        description: '',
        venue: 'Hall',
        starts_at: '2027-01-01T19:00:00Z',
        ends_at: '2027-01-01T21:00:00Z',
      }),
    ),
    http.get('*/api/v1/events/event-1/seats', () =>
      HttpResponse.json({
        data: [testSeat('A 1 1'), testSeat('A 1 2')],
        pagination: { limit: 100, offset: 0, total: 2, has_more: false },
      }),
    ),
  );
}

function answerBooking(answer: () => Response) {
  const sent: unknown[] = [];
  server.use(
    http.post('*/api/v1/bookings', async ({ request }) => {
      sent.push(await request.json());
      return answer();
    }),
  );
  return sent;
}

async function chooseSeatAndBook() {
  const user = userEvent.setup();
  await user.click(
    await screen.findByRole('button', { name: /^A, row 1, seat 2,/ }),
  );
  await user.dblClick(screen.getByRole('button', { name: 'Book 1 seat' }));
  return user;
}

describe('booking seats', () => {
  it('sends one booking and follows it on its own page', async () => {
    sessionStore.signIn(testToken());
    eventWithSeats();
    const created = testBooking({ seat_ids: ['A 1 2'] });
    const sent = answerBooking(() =>
      HttpResponse.json(created, { status: 202 }),
    );
    server.use(
      http.get('*/api/v1/bookings/booking-1', () => HttpResponse.json(created)),
    );
    const { router } = renderApp('/events/event-1');

    await chooseSeatAndBook();

    expect(await screen.findByText('Reserving your seats…')).toBeVisible();
    expect(router.state.location.pathname).toBe('/bookings/booking-1');
    expect(sent).toEqual([{ event_id: 'event-1', seat_ids: ['A 1 2'] }]);
    expect(sessionStorage.getItem('tickets.selection.event-1')).toBeNull();
  });

  it('explains the seat limit and lets the user change the selection', async () => {
    sessionStore.signIn(testToken());
    eventWithSeats();
    const sent = answerBooking(() =>
      HttpResponse.json({ error: 'seat limit reached' }, { status: 409 }),
    );
    renderApp('/events/event-1');

    const user = await chooseSeatAndBook();
    expect(await screen.findByText(/at most 10 seats/)).toBeVisible();
    const sentSoFar = sent.length;
    await user.click(screen.getByRole('button', { name: 'Book 1 seat' }));

    await waitFor(() => expect(sent).toHaveLength(sentSoFar + 1));
  });

  it('leaves the user where they are when the answer comes after they left', async () => {
    sessionStore.signIn(testToken());
    eventWithSeats();
    let answer = () => {};
    const held = new Promise<void>((resolve) => {
      answer = resolve;
    });
    server.use(
      http.post('*/api/v1/bookings', async () => {
        await held;
        return HttpResponse.json(testBooking({ seat_ids: ['A 1 2'] }), {
          status: 202,
        });
      }),
      http.get('*/api/v1/bookings', () =>
        HttpResponse.json({
          data: [],
          pagination: { limit: 20, offset: 0, total: 0, has_more: false },
        }),
      ),
    );
    const { router, client } = renderApp('/events/event-1');

    await chooseSeatAndBook();
    await act(() => router.navigate('/bookings'));
    answer();

    await waitFor(() =>
      expect(
        client.getQueryData(bookingKeys.detail('booking-1')),
      ).toBeDefined(),
    );
    expect(router.state.location.pathname).toBe('/bookings');
    expect(sessionStorage.getItem('tickets.selection.event-1')).toBeNull();
  });

  it.each([
    ['a server error', () => new HttpResponse(null, { status: 503 })],
    ['a lost connection', () => HttpResponse.error()],
  ])('does not resend after %s, and says to check', async (_, answer) => {
    sessionStore.signIn(testToken());
    eventWithSeats();
    const sent = answerBooking(answer);
    const { router } = renderApp('/events/event-1');

    await chooseSeatAndBook();

    expect(
      await screen.findByText(/could not confirm whether your booking/),
    ).toBeVisible();
    expect(router.state.location.pathname).toBe('/bookings');
    expect(sent).toHaveLength(1);
  });
});
