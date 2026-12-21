import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw/http';
import { describe, expect, it, vi } from 'vitest';
import { testBooking } from '@/features/bookings/testing/booking';
import { testSeat } from '@/features/seats/testing/seat';
import { sessionStore } from '@/shared/session/sessionStore';
import { server } from '@/shared/testing/server';
import { testToken } from '@/shared/testing/token';
import { emptyMenu } from './testing/emptyMenu';
import { renderApp } from './testing/renderApp';

const events: Record<string, { name: string; starts: string; ends: string }> = {
  'event-soon': {
    name: 'Soon show',
    starts: '2098-01-01T19:00:00Z',
    ends: '2098-01-01T21:00:00Z',
  },
  'event-later': {
    name: 'Later show',
    starts: '2099-06-01T19:00:00Z',
    ends: '2099-06-01T21:00:00Z',
  },
  'event-old': {
    name: 'Old show',
    starts: '2020-01-01T19:00:00Z',
    ends: '2020-01-01T21:00:00Z',
  },
};

function walletServer(bookings: ReturnType<typeof testBooking>[]) {
  server.use(
    http.get('*/api/v1/bookings', () =>
      HttpResponse.json({
        data: bookings,
        pagination: {
          limit: 20,
          offset: 0,
          total: bookings.length,
          has_more: false,
        },
      }),
    ),
    http.get('*/api/v1/events/:id', ({ params }) => {
      const event = events[String(params.id)];
      return event
        ? HttpResponse.json({
            id: params.id,
            name: event.name,
            description: '',
            venue: 'Hall',
            starts_at: event.starts,
            ends_at: event.ends,
          })
        : HttpResponse.json({ error: 'not found' }, { status: 404 });
    }),
  );
}

describe('the tickets wallet', () => {
  it('lists upcoming tickets by date, then past and cancelled ones muted below', async () => {
    sessionStore.signIn(testToken());
    walletServer([
      testBooking({ id: 'b-old', event_id: 'event-old', status: 'confirmed' }),
      testBooking({
        id: 'b-later',
        event_id: 'event-later',
        status: 'confirmed',
      }),
      testBooking({
        id: 'b-cancelled',
        event_id: 'event-soon',
        status: 'cancelled',
      }),
      testBooking({ id: 'b-soon', event_id: 'event-soon', status: 'held' }),
    ]);
    renderApp('/bookings');

    const upcoming = within(
      await screen.findByRole('region', { name: 'Upcoming' }),
    );
    await waitFor(() =>
      expect(
        upcoming.getAllByRole('link', { name: /^View ticket/ }),
      ).toHaveLength(2),
    );
    const past = within(
      screen.getByRole('region', { name: 'Past and cancelled' }),
    );

    const hrefs = (scope: typeof upcoming) =>
      scope
        .getAllByRole('link', { name: /^View ticket/ })
        .map((link) => link.getAttribute('href'));
    expect(hrefs(upcoming)).toEqual(['/bookings/b-soon', '/bookings/b-later']);
    expect(hrefs(past)).toEqual(['/bookings/b-cancelled', '/bookings/b-old']);
    for (const link of upcoming.getAllByRole('link', {
      name: /^View ticket/,
    })) {
      expect(link.closest('li')).not.toHaveClass('bg-surface-muted');
    }
    const cardOf = (scope: typeof upcoming, id: string) =>
      scope
        .getAllByRole('link', { name: /^View ticket/ })
        .find((link) => link.getAttribute('href') === `/bookings/${id}`)
        ?.closest('li');
    expect(cardOf(upcoming, 'b-soon')).toHaveClass('border-l-warning');
    expect(cardOf(upcoming, 'b-later')).toHaveClass('border-l-success');
    expect(cardOf(past, 'b-old')).toHaveClass('border-l-line-strong');
    expect(
      upcoming.getByRole('link', {
        name: /^View ticket for Soon show, booked /,
      }),
    ).toBeVisible();
    for (const link of past.getAllByRole('link', { name: /^View ticket/ })) {
      expect(link.closest('li')).toHaveClass('bg-surface-muted');
    }
    expect(
      screen
        .getAllByRole('heading', { level: 2 })
        .map((heading) => heading.textContent),
    ).toEqual(['Upcoming', 'Past and cancelled']);
    expect(screen.getByRole('navigation', { name: 'Main' })).toHaveTextContent(
      'My tickets',
    );
  });

  it('shows the event, date, seats, reference and a print action on a ticket', async () => {
    sessionStore.signIn(testToken());
    const print = vi.spyOn(window, 'print').mockImplementation(() => {});
    server.use(
      emptyMenu(),
      http.get('*/api/v1/bookings/b-1', () =>
        HttpResponse.json(
          testBooking({
            id: 'b-1',
            event_id: 'event-later',
            seat_ids: ['A 1 2'],
            status: 'confirmed',
          }),
        ),
      ),
      http.get('*/api/v1/events/event-later', () =>
        HttpResponse.json({
          id: 'event-later',
          name: 'Later show',
          description: '',
          venue: 'Hall',
          starts_at: events['event-later']!.starts,
          ends_at: events['event-later']!.ends,
        }),
      ),
      http.get('*/api/v1/events/event-later/seats', () =>
        HttpResponse.json({
          data: [testSeat('A 1 2')],
          pagination: { limit: 100, offset: 0, total: 1, has_more: false },
        }),
      ),
      http.get('*/api/v1/product-orders', () =>
        HttpResponse.json({
          data: [],
          pagination: { limit: 20, offset: 0, total: 0, has_more: false },
        }),
      ),
    );
    renderApp('/bookings/b-1');

    const ticket = within(
      await screen.findByRole('region', { name: 'Ticket' }),
    );
    expect(await ticket.findByText('Later show')).toBeVisible();
    expect(ticket.getByText('2099')).toBeVisible();
    expect(await ticket.findByText(/A, row 1, seat 2/)).toBeVisible();
    expect(ticket.getByText('b-1')).toBeVisible();
    await userEvent.click(ticket.getByRole('button', { name: 'Print ticket' }));
    expect(print).toHaveBeenCalledOnce();
  });

  it.each([
    ['the wallet', '/bookings', '*/api/v1/bookings'],
    ['a ticket', '/bookings/b-1', '*/api/v1/bookings/b-1'],
  ])(
    'shows no access, then a lost connection, inside the site shell on %s',
    async (_, path, route) => {
      sessionStore.signIn(testToken());
      server.use(
        http.get(route, () =>
          HttpResponse.json({ error: 'no' }, { status: 403 }),
        ),
      );
      renderApp(path);

      expect(await screen.findByRole('alert')).toHaveTextContent(
        /do not have access/,
      );
      expect(screen.getByRole('banner')).toBeVisible();
      expect(screen.getByRole('contentinfo')).toBeVisible();

      server.use(http.get(route, () => HttpResponse.error()));
      await userEvent.click(screen.getByRole('button', { name: 'Try again' }));

      expect(await screen.findByText(/Cannot reach the server/)).toBeVisible();
      expect(screen.getByRole('banner')).toBeVisible();
      expect(screen.getByRole('button', { name: 'Try again' })).toBeVisible();
    },
  );
});
