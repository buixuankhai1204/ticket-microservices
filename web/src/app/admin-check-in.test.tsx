import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw/http';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { sessionStore } from '@/shared/session/sessionStore';
import { server } from '@/shared/testing/server';
import { TEST_USER_ID, testToken } from '@/shared/testing/token';
import { renderApp } from './testing/renderApp';

const jazzNight = {
  id: 'event-1',
  name: 'Jazz night',
  description: '',
  venue: 'Main hall',
  starts_at: '2030-07-01T18:00:00Z',
  ends_at: '2099-07-01T21:00:00Z',
};

function summary(checkedIn: number) {
  return HttpResponse.json({
    by_status: { pending: 0, held: 0, confirmed: 12, cancelled: 0 },
    confirmed_seats: 29,
    ticket_value_minor: 145000,
    discount_minor: 0,
    net_minor: 145000,
    checked_in_bookings: 3,
    checked_in_seats: checkedIn,
    open_bookings: 12,
  });
}

function admitted(id: string) {
  return HttpResponse.json({
    id,
    user_id: 'customer-1',
    event_id: 'event-1',
    seat_ids: ['seat-1', 'seat-2'],
    status: 'confirmed',
    failure_reason: null,
    hold_expires_at: null,
    subtotal_minor: 5000,
    total_minor: 5000,
    discount: null,
    created_at: '2030-06-01T12:00:00Z',
    updated_at: '2030-07-01T17:00:00Z',
    cancelled_by: null,
    cancel_note: null,
    checked_in_at: '2030-07-01T17:00:00Z',
    checked_in_by: TEST_USER_ID,
  });
}

function heldAdmissions() {
  let answer = () => {};
  const answered = new Promise<void>((resolve) => {
    answer = resolve;
  });
  const sent: string[] = [];
  server.use(
    http.post('*/api/v1/admin/bookings/:id/check-in', async ({ params }) => {
      sent.push(String(params.id));
      await answered;
      return admitted(String(params.id));
    }),
  );
  return { sent, answer: () => answer() };
}

function refused(status: number, extra: object = {}) {
  return HttpResponse.json({ error: 'refused', ...extra }, { status });
}

const field = () => screen.findByRole('textbox', { name: 'Booking id' });

const scan = async (id: string) =>
  userEvent.type(await field(), `${id}{Enter}`, { skipClick: true });

const result = (bookingId: string) =>
  screen.getByText(`Booking ${bookingId}`).parentElement;

async function leave(router: ReturnType<typeof renderApp>['router']) {
  await router.navigate('/nowhere');
  await waitFor(() =>
    expect(screen.queryByLabelText('Event')).not.toBeInTheDocument(),
  );
}

describe('door check-in', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  beforeEach(() => {
    sessionStore.signIn(testToken());
    server.use(
      http.get('*/config.json', () =>
        HttpResponse.json({ adminUserIds: TEST_USER_ID }),
      ),
      http.get('*/api/v1/events', ({ request }) => {
        const upcoming = new URL(request.url).searchParams.get('upcoming');
        const data = upcoming === 'true' ? [jazzNight] : [];
        return HttpResponse.json({
          data,
          pagination: {
            limit: 100,
            offset: 0,
            total: data.length,
            has_more: false,
          },
        });
      }),
      http.get('*/api/v1/admin/bookings/summary', () => summary(7)),
    );
  });

  it('accepts a scan, counts it and is ready for the next one', async () => {
    let checkedIn = 7;
    let sent: unknown;
    server.use(
      http.get('*/api/v1/admin/bookings/summary', () => summary(checkedIn)),
      http.post('*/api/v1/admin/bookings/b1/check-in', async ({ request }) => {
        sent = await request.json();
        checkedIn = 9;
        return admitted('b1');
      }),
    );
    const { router } = renderApp('/admin/check-in');
    const user = userEvent.setup();

    await screen.findByRole('option', { name: /Jazz night/ });
    await user.selectOptions(screen.getByLabelText('Event'), 'event-1');
    expect(router.state.location.search).toBe('?event=event-1');
    expect(await field()).toHaveFocus();
    const count = await screen.findByText('Checked in 7 of 29 seats');
    expect(count.parentElement).toHaveAttribute('aria-live', 'polite');

    await scan('b1');

    expect(await screen.findByText('Accepted')).toBeVisible();
    expect(result('b1')).toHaveTextContent('2 seats.');
    expect(sent).toEqual({ event_id: 'event-1' });
    expect(await screen.findByText('Checked in 9 of 29 seats')).toBeVisible();
    expect(await field()).toHaveValue('');
    expect(await field()).toHaveFocus();

    await user.click(screen.getByRole('button', { name: 'Check in' }));
    expect(await field()).toHaveFocus();
    for (const blank of [document.body, screen.getByRole('main')]) {
      await user.click(blank);
      await waitFor(async () => expect(await field()).toHaveFocus());
    }
  });

  it.each([
    [
      'a repeated scan',
      () =>
        refused(409, {
          code: 'already_checked_in',
          checked_in_at: '2030-07-01T17:00:00Z',
        }),
      /^RefusedAlready checked in at .*2030.*\./,
    ],
    [
      'a booking for another event',
      () => refused(409, { code: 'wrong_event' }),
      /^RefusedThis booking is for another event\./,
    ],
    [
      'an unconfirmed booking',
      () => refused(409, { code: 'not_confirmed' }),
      /^RefusedThis booking is not confirmed\./,
    ],
    [
      'an unknown booking',
      () => refused(404),
      /^RefusedNo booking has this id\./,
    ],
    [
      'a code that is no booking id',
      () => refused(400),
      /^RefusedThis is not a booking id\./,
    ],
    [
      'a lost connection',
      () => HttpResponse.error(),
      /^Check failedCannot reach the server\..*Scan the booking again\./,
    ],
  ])('gives the reason for %s', async (_, answer, text) => {
    server.use(http.post('*/api/v1/admin/bookings/b1/check-in', answer));
    renderApp('/admin/check-in?event=event-1');

    await scan('b1');

    await waitFor(() => expect(result('b1')).toHaveTextContent(text));
    expect(await field()).toHaveFocus();
    expect(await field()).toHaveValue('');
  });

  it('queues the scans that arrive during a check and answers each', async () => {
    let answer = () => {};
    const answered = new Promise<void>((resolve) => {
      answer = resolve;
    });
    const sent: string[] = [];
    server.use(
      http.post('*/api/v1/admin/bookings/:id/check-in', async ({ params }) => {
        const id = String(params.id);
        sent.push(id);
        await answered;
        return id === 'b2'
          ? refused(409, { code: 'wrong_event' })
          : admitted(id);
      }),
    );
    renderApp('/admin/check-in?event=event-1');

    await scan('b1');
    await scan('b2');
    await scan('b3');
    await waitFor(() => expect(result('b3')).toHaveTextContent('Checking…'));
    expect(await field()).toHaveValue('');
    expect(sent).toEqual(['b1']);

    answer();

    await waitFor(() => expect(result('b3')).toHaveTextContent('Accepted'));
    expect(result('b1')).toHaveTextContent('Accepted');
    expect(result('b2')).toHaveTextContent('for another event');
    expect(sent).toEqual(['b1', 'b2', 'b3']);

    await scan('b4');

    await waitFor(() => expect(result('b4')).toHaveTextContent('Accepted'));
    expect(screen.getAllByText(/^Booking b/)).toHaveLength(1);
  });

  it('stays on the event while its scans are being checked', async () => {
    const { sent, answer } = heldAdmissions();
    const { router } = renderApp('/admin/check-in?event=event-1');
    const user = userEvent.setup();
    const event = () => screen.getByLabelText('Event');
    const cards = () => screen.queryAllByText(/^Booking b/);

    await scan('b1');
    await scan('b2');

    await waitFor(() => expect(event()).toBeDisabled());
    expect(screen.getByText('Locked while scans are checked.')).toBeVisible();

    const menu = screen.getByRole('navigation', { name: 'Admin' });
    await user.click(within(menu).getByRole('link', { name: 'Check-in' }));
    await waitFor(() =>
      expect(router.state.location.search).toBe('?event=event-1'),
    );
    expect(cards()).toHaveLength(2);

    answer();

    await waitFor(() => expect(event()).toBeEnabled());
    expect(sent).toEqual(['b1', 'b2']);
    expect(result('b1')).toHaveTextContent('Accepted');
    expect(result('b2')).toHaveTextContent('Accepted');
    expect(router.state.location.search).toBe('?event=event-1');
  });

  it('keeps answers that arrived while away until the session ends', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const { answer } = heldAdmissions();
    const { router, client } = renderApp('/admin/check-in?event=event-1');

    await scan('b1');
    await scan('b2');
    await leave(router);
    answer();
    await waitFor(() => expect(client.isMutating()).toBe(0));
    await vi.advanceTimersByTimeAsync(10 * 60_000);
    await router.navigate('/admin/check-in?event=event-1');

    expect(await field()).toBeVisible();
    expect(result('b1')).toHaveTextContent('Accepted');
    expect(result('b2')).toHaveTextContent('Accepted');

    sessionStore.signOut();
    await waitFor(() =>
      expect(screen.queryByLabelText('Event')).not.toBeInTheDocument(),
    );
    sessionStore.signIn(testToken());
    await router.navigate('/admin/check-in?event=event-1');

    expect(await field()).toBeVisible();
    expect(screen.queryAllByText(/^Booking b/)).toHaveLength(0);
  });

  it.each([
    ['the count', http.get, 'summary'],
    ['the check-in', http.post, 'b1/check-in'],
  ])('says there is no access when %s is a 403', async (_, on, path) => {
    server.use(on(`*/api/v1/admin/bookings/${path}`, () => refused(403)));
    const { router } = renderApp('/admin/check-in?event=event-1');

    if (on === http.post) {
      await scan('b1');
    }

    expect(await screen.findByText(/no access/)).toBeVisible();
    expect(
      screen.queryByRole('textbox', { name: 'Booking id' }),
    ).not.toBeInTheDocument();

    if (on === http.post) {
      await leave(router);
      await router.navigate('/admin/check-in?event=event-1');
      expect(await field()).toBeVisible();
    }
  });
});
