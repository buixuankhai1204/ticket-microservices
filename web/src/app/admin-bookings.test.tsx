import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw/http';
import { beforeEach, describe, expect, it } from 'vitest';
import { sessionStore } from '@/shared/session/sessionStore';
import { server } from '@/shared/testing/server';
import { TEST_USER_ID, testToken } from '@/shared/testing/token';
import { renderApp } from './testing/renderApp';

const BOOKING_ID = 'aaaaaaaa-1111-4111-8111-111111111111';
const EVENT_ID = 'bbbbbbbb-2222-4222-8222-222222222222';
const CUSTOMER_ID = 'cccccccc-3333-4333-8333-333333333333';

const booking = {
  id: BOOKING_ID,
  user_id: CUSTOMER_ID,
  event_id: EVENT_ID,
  seat_ids: ['seat-1', 'seat-2'],
  status: 'confirmed',
  failure_reason: null,
  hold_expires_at: null,
  subtotal_minor: 5000,
  total_minor: 4500,
  discount: {
    status: 'applied',
    stars: 2,
    percent: 10,
    discount_minor: 500,
    reason: null,
  },
  created_at: '2030-06-01T12:00:00Z',
  updated_at: '2030-06-01T12:05:00Z',
  cancelled_by: null,
  cancel_note: null,
  checked_in_at: '2030-06-02T18:00:00Z',
  checked_in_by: 'admin-7',
};

const cancelled = {
  ...booking,
  status: 'cancelled',
  failure_reason: 'admin_cancelled',
  cancelled_by: TEST_USER_ID,
  cancel_note: 'asked by phone',
  checked_in_at: null,
  checked_in_by: null,
};

const arriving = { ...booking, checked_in_at: null, checked_in_by: null };

function page(data: object[], offset = 0, total = data.length) {
  return HttpResponse.json({
    data,
    pagination: { limit: 20, offset, total, has_more: offset + 20 < total },
  });
}

const failure = (status: number, error: string) => () =>
  HttpResponse.json({ error }, { status });

const panel = () => within(screen.getByRole('dialog', { name: 'Booking' }));

const timeline = async () =>
  within(await screen.findByRole('list', { name: 'Timeline' }))
    .getAllByRole('listitem')
    .map((item) => item.textContent);

describe('admin bookings screen', () => {
  beforeEach(() => {
    sessionStore.signIn(testToken());
    server.use(
      http.get('*/config.json', () =>
        HttpResponse.json({ adminUserIds: TEST_USER_ID }),
      ),
      http.get('*/api/v1/events', () =>
        HttpResponse.json({
          data: [
            {
              id: EVENT_ID,
              name: 'Jazz night',
              description: '',
              venue: 'Main hall',
              starts_at: '2030-07-01T18:00:00Z',
              ends_at: '2030-07-01T21:00:00Z',
            },
          ],
          pagination: { limit: 100, offset: 0, total: 1, has_more: false },
        }),
      ),
      http.get('*/api/v1/admin/bookings', () => page([booking])),
      http.get(`*/api/v1/admin/bookings/${BOOKING_ID}`, () =>
        HttpResponse.json(booking),
      ),
      http.get(`*/api/v1/users/${CUSTOMER_ID}`, () =>
        HttpResponse.json({ id: CUSTOMER_ID, email: 'cara@example.com' }),
      ),
    );
  });

  it('looks a booking up by its full id and shows it in a panel', async () => {
    const { router } = renderApp('/admin/bookings');
    const user = userEvent.setup();
    const input = await screen.findByLabelText('Booking ID');
    const find = screen.getByRole('button', { name: 'Find booking' });

    await user.type(input, 'aaaaaaaa');
    await user.click(find);
    expect(input).toHaveAccessibleDescription(/Enter a full booking id/);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    await user.clear(input);
    await user.type(input, `  ${BOOKING_ID.toUpperCase()} `);
    await user.click(find);

    expect(await screen.findByText('cara@example.com')).toBeVisible();
    expect(router.state.location.search).toBe(`?booking=${BOOKING_ID}`);
    expect(panel().getByText(/50\.00$/)).toBeVisible();
    expect(panel().getByText(/5\.00 for 2 stars/)).toBeVisible();
    expect(panel().getByText(/45\.00$/)).toBeVisible();
    expect(await timeline()).toEqual([
      expect.stringMatching(/^Created.*2030/),
      'Held',
      'Confirmed',
      expect.stringMatching(/^Checked in.*2030.*By admin admin-7$/),
    ]);

    await user.click(panel().getByRole('button', { name: 'Close' }));

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(router.state.location.search).toBe('');
    expect(find).toHaveFocus();
  });

  it('keeps the filters in the URL and starts again at the first page', async () => {
    const asked: string[] = [];
    server.use(
      http.get('*/api/v1/admin/bookings', ({ request }) => {
        const query = new URL(request.url).searchParams;
        asked.push(query.toString());
        return page([booking], Number(query.get('offset')), 41);
      }),
    );
    const { router } = renderApp('/admin/bookings?offset=20');
    const user = userEvent.setup();
    await screen.findByRole('option', { name: 'Jazz night' });

    await user.selectOptions(screen.getByLabelText('Event'), EVENT_ID);
    await user.click(screen.getByRole('radio', { name: 'Confirmed' }));
    await user.selectOptions(screen.getByLabelText('Checked in'), 'false');

    await waitFor(() =>
      expect(asked.at(-1)).toBe(
        `event_id=${EVENT_ID}&status=confirmed&checked_in=false&limit=20&offset=0`,
      ),
    );
    expect(router.state.location.search).toBe(
      `?event=${EVENT_ID}&status=confirmed&checked_in=false`,
    );
    expect(asked[0]).toBe('limit=20&offset=20');
  });

  it('cancels a booking once a note is given and confirmed', async () => {
    let current: typeof booking | typeof cancelled = booking;
    let sent: unknown;
    server.use(
      http.get('*/api/v1/admin/bookings', () => page([current])),
      http.get(`*/api/v1/admin/bookings/${BOOKING_ID}`, () =>
        HttpResponse.json(current),
      ),
      http.post(
        `*/api/v1/admin/bookings/${BOOKING_ID}/cancel`,
        async ({ request }) => {
          sent = await request.json();
          current = cancelled;
          return HttpResponse.json(cancelled);
        },
      ),
    );
    renderApp('/admin/bookings');
    const user = userEvent.setup();

    await user.click(await screen.findByRole('button', { name: BOOKING_ID }));
    await user.click(
      await screen.findByRole('button', { name: 'Cancel booking' }),
    );
    const confirm = screen.getByRole('button', {
      name: 'Yes, cancel the booking',
    });
    await user.type(screen.getByLabelText('Note'), '   ');
    expect(confirm).toBeDisabled();
    expect(sent).toBeUndefined();
    await user.type(screen.getByLabelText('Note'), 'asked by phone  ');
    await user.click(confirm);

    expect(await screen.findByText('Booking cancelled.')).toBeVisible();
    expect(sent).toEqual({ note: 'asked by phone' });
    expect(await timeline()).toEqual([
      expect.stringMatching(/^Created/),
      `CancelledBy admin ${TEST_USER_ID}An admin cancelled it.Note: asked by phone`,
    ]);
    expect(
      panel().queryByRole('button', { name: 'Cancel booking' }),
    ).not.toBeInTheDocument();
    expect(screen.getByRole('dialog', { name: 'Booking' })).toContainElement(
      document.activeElement as HTMLElement,
    );
  });

  it('checks a booking in from the panel and leaves the door screen empty', async () => {
    let current: object = arriving;
    let sent: unknown;
    server.use(
      http.get('*/api/v1/admin/bookings', () => page([current])),
      http.get(`*/api/v1/admin/bookings/${BOOKING_ID}`, () =>
        HttpResponse.json(current),
      ),
      http.get('*/api/v1/admin/bookings/summary', () =>
        HttpResponse.json({
          by_status: { pending: 0, held: 0, confirmed: 1, cancelled: 0 },
          confirmed_seats: 2,
          ticket_value_minor: 5000,
          discount_minor: 500,
          net_minor: 4500,
          checked_in_bookings: 1,
          checked_in_seats: 2,
          open_bookings: 1,
        }),
      ),
      http.post(
        `*/api/v1/admin/bookings/${BOOKING_ID}/check-in`,
        async ({ request }) => {
          sent = await request.json();
          current = booking;
          return HttpResponse.json(booking);
        },
      ),
    );
    const { router } = renderApp('/admin/bookings');
    const user = userEvent.setup();
    const row = () =>
      screen.getByRole('row', { name: new RegExp(BOOKING_ID), hidden: true });

    await user.click(await screen.findByRole('button', { name: BOOKING_ID }));
    const checkIn = await screen.findByRole('button', { name: 'Check in' });
    expect(row()).toHaveTextContent(/—$/);
    await user.click(checkIn);

    expect(await screen.findByText('Booking checked in.')).toBeVisible();
    expect(sent).toEqual({ event_id: EVENT_ID });
    expect((await timeline()).at(-1)).toMatch(/^Checked in.*By admin admin-7$/);
    await waitFor(() => expect(row()).not.toHaveTextContent(/—$/));
    expect(checkIn).not.toBeInTheDocument();
    expect(screen.getByRole('dialog', { name: 'Booking' })).toContainElement(
      document.activeElement as HTMLElement,
    );

    await router.navigate(`/admin/check-in?event=${EVENT_ID}`);

    expect(
      await screen.findByText('Checked in 2 of 2 seats'),
    ).toBeInTheDocument();
    expect(screen.queryByText(`Booking ${BOOKING_ID}`)).not.toBeInTheDocument();
  });

  it.each([
    ['held', { ...arriving, status: 'held' }],
    ['cancelled', cancelled],
    ['already checked in', booking],
  ])('offers no check-in for a booking that is %s', async (_, shown) => {
    server.use(
      http.get(`*/api/v1/admin/bookings/${BOOKING_ID}`, () =>
        HttpResponse.json(shown),
      ),
    );
    renderApp(`/admin/bookings?booking=${BOOKING_ID}`);

    expect(await screen.findByRole('list', { name: 'Timeline' })).toBeVisible();
    expect(
      panel().queryByRole('button', { name: 'Check in' }),
    ).not.toBeInTheDocument();
  });

  it.each([
    [
      'an earlier check-in',
      409,
      { code: 'already_checked_in', checked_in_at: '2030-06-02T18:00:00Z' },
      booking,
      /^Already checked in at .*2030/,
    ],
    [
      'a booking no longer confirmed',
      409,
      { code: 'not_confirmed' },
      cancelled,
      'This booking is not confirmed.',
    ],
    [
      'a server failure',
      500,
      {},
      arriving,
      'We could not confirm the check-in. Check the booking before you try again.',
    ],
    ['a 403', 403, {}, arriving, 'You have no access to this page.'],
  ])(
    'says why a check-in is refused for %s and reloads the booking',
    async (_, status, body, after, shown) => {
      let current: object = arriving;
      server.use(
        http.get(`*/api/v1/admin/bookings/${BOOKING_ID}`, () =>
          HttpResponse.json(current),
        ),
        http.post(`*/api/v1/admin/bookings/${BOOKING_ID}/check-in`, () => {
          current = after;
          return HttpResponse.json({ error: 'refused', ...body }, { status });
        }),
      );
      renderApp(`/admin/bookings?booking=${BOOKING_ID}`);
      const user = userEvent.setup();

      await user.click(await screen.findByRole('button', { name: 'Check in' }));

      expect(await panel().findByText(shown)).toBeVisible();
      expect(
        panel().queryAllByRole('button', { name: 'Check in' }),
      ).toHaveLength(after === arriving ? 1 : 0);
      expect(screen.queryByText('Booking checked in.')).not.toBeInTheDocument();
    },
  );

  it.each([
    [409, 'booking is already cancelled', 'This booking is already cancelled.'],
    [403, 'forbidden', 'You have no access to this page.'],
  ])('says why a cancel answered %s', async (status, error, shown) => {
    server.use(
      http.post(
        `*/api/v1/admin/bookings/${BOOKING_ID}/cancel`,
        failure(status, error),
      ),
    );
    renderApp(`/admin/bookings?booking=${BOOKING_ID}`);
    const user = userEvent.setup();

    await user.click(
      await screen.findByRole('button', { name: 'Cancel booking' }),
    );
    await user.type(screen.getByLabelText('Note'), 'asked by phone');
    await user.click(
      screen.getByRole('button', { name: 'Yes, cancel the booking' }),
    );

    expect(await screen.findByText(shown)).toBeVisible();
  });

  it.each([403, 404])(
    'hides the email when the user service answers %s',
    async (status) => {
      server.use(
        http.get(
          `*/api/v1/users/${CUSTOMER_ID}`,
          failure(status, 'user not found'),
        ),
      );
      renderApp(`/admin/bookings?booking=${BOOKING_ID}`);

      expect(await screen.findByText('Email hidden')).toBeVisible();
      expect(
        panel().getByRole('button', { name: 'Cancel booking' }),
      ).toBeEnabled();
    },
  );

  it('shows the no-access state when the booking service answers 403', async () => {
    server.use(
      http.get('*/api/v1/admin/bookings', failure(403, 'forbidden')),
      http.get(
        `*/api/v1/admin/bookings/${BOOKING_ID}`,
        failure(403, 'forbidden'),
      ),
    );
    renderApp(`/admin/bookings?booking=${BOOKING_ID}`);

    const dialog = await screen.findByRole('dialog', { name: 'Booking' });
    expect(await within(dialog).findByText(/no access/)).toBeVisible();
    await userEvent.click(
      within(dialog).getByRole('button', { name: 'Close' }),
    );

    expect(screen.getByText(/no access/)).toBeVisible();
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
  });
});
