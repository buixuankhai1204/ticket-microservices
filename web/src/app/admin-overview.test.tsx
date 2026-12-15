import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw/http';
import { beforeEach, describe, expect, it } from 'vitest';
import { sessionStore } from '@/shared/session/sessionStore';
import { server } from '@/shared/testing/server';
import { TEST_USER_ID, testToken } from '@/shared/testing/token';
import { renderApp } from './testing/renderApp';

const DAY_MS = 24 * 60 * 60 * 1000;
const inDays = (days: number) =>
  new Date(Date.now() + days * DAY_MS).toISOString();

function row(
  id: string,
  name: string,
  days: number,
  status = 'on_sale',
  booked = 0,
) {
  return {
    event: {
      id,
      name,
      description: '',
      venue: 'Main hall',
      starts_at: inDays(days),
      ends_at: inDays(days + 0.1),
      created_at: '2030-06-01T12:00:00Z',
      status,
      cancel_reason: null,
    },
    seats: { capacity: 100, available: 100 - booked, reserved: 0, booked },
  };
}

function page(data: ReturnType<typeof row>[], total = data.length) {
  return HttpResponse.json({
    data,
    pagination: { limit: 100, offset: 0, total, has_more: total > data.length },
  });
}

function summary(checkedIn: number) {
  return HttpResponse.json({
    by_status: { pending: 0, held: 0, confirmed: 1, cancelled: 0 },
    confirmed_seats: checkedIn,
    ticket_value_minor: 0,
    discount_minor: 0,
    net_minor: 0,
    checked_in_bookings: checkedIn,
    checked_in_seats: checkedIn,
    open_bookings: 0,
  });
}

const events = [
  row('jazz', 'Jazz night', 20, 'on_sale', 50),
  row('rock', 'Rock night', 30, 'on_sale', 30),
  row('soon', 'Quiet show', 3),
  row('hold', 'Comedy hour', 40, 'paused'),
  row('sketch', 'Secret show', 30, 'draft'),
];

const card = (label: string) =>
  within(screen.getByText(label).closest('div') as HTMLElement);

describe('admin overview', () => {
  beforeEach(() => {
    sessionStore.signIn(testToken());
    server.use(
      http.get('*/config.json', () =>
        HttpResponse.json({ adminUserIds: TEST_USER_ID }),
      ),
    );
  });

  it('shows the cards, what needs attention and the top events', async () => {
    const asked: string[] = [];
    server.use(
      http.get('*/api/v1/admin/events', ({ request }) => {
        const query = new URL(request.url).searchParams;
        expect(query.get('limit')).toBe('100');
        expect(query.get('offset')).toBe('0');
        return page(events);
      }),
      http.get('*/api/v1/admin/bookings/summary', ({ request }) => {
        const id = new URL(request.url).searchParams.get('event_id') ?? '';
        asked.push(id);
        return summary(id === 'jazz' ? 7 : 2);
      }),
    );
    renderApp('/admin');

    await screen.findByText('Events on sale');
    expect(await card('Events on sale').findByText('3')).toBeVisible();
    expect(card('Seats sold').getByText('80')).toBeVisible();
    expect(card('Sell-through').getByText('16%')).toBeVisible();
    expect(await card('Check-ins').findByText('9')).toBeVisible();
    expect(asked.sort()).toEqual(['jazz', 'rock']);

    const attention = within(
      screen.getByRole('region', { name: 'Needs attention' }),
    );
    expect(attention.getByRole('link', { name: 'Comedy hour' })).toBeVisible();
    expect(attention.getByText('Sales are paused')).toBeVisible();
    expect(attention.getByRole('link', { name: 'Quiet show' })).toBeVisible();
    expect(
      attention.queryByRole('link', { name: 'Secret show' }),
    ).not.toBeInTheDocument();
    expect(
      attention.queryByRole('link', { name: 'Jazz night' }),
    ).not.toBeInTheDocument();

    const top = within(screen.getByRole('region', { name: 'Top events' }));
    expect(
      top.getAllByRole('listitem').map((item) => item.textContent),
    ).toEqual([
      'Jazz night50 of 100 seats sold (50%)',
      'Rock night30 of 100 seats sold (30%)',
    ]);
    expect(top.getByRole('link', { name: 'Jazz night' })).toHaveAttribute(
      'href',
      '/admin/events/jazz',
    );
    expect(screen.queryByText(/cover the first 100/)).not.toBeInTheDocument();

    const draftList = within(screen.getByRole('region', { name: 'Drafts' }));
    expect(
      draftList.getByRole('link', { name: 'Secret show' }),
    ).toHaveAttribute('href', '/admin/events/sketch');
    expect(draftList.getAllByRole('listitem')).toHaveLength(1);
  });

  it('says there are no drafts when none exist', async () => {
    server.use(
      http.get('*/api/v1/admin/events', () => page([events[2]!])),
      http.get('*/api/v1/admin/bookings/summary', () => summary(0)),
    );
    renderApp('/admin');

    expect(await screen.findByText('No drafts.')).toBeVisible();
  });

  it('says the figures cover the first 100 when more events exist', async () => {
    server.use(
      http.get('*/api/v1/admin/events', () => page(events, 101)),
      http.get('*/api/v1/admin/bookings/summary', () => summary(0)),
    );
    renderApp('/admin');

    expect(
      await screen.findByText(
        /There are 101 events\. These figures cover the first 100\./,
      ),
    ).toBeVisible();
  });

  it('keeps the other cards when the check-ins read is refused', async () => {
    server.use(
      http.get('*/api/v1/admin/events', () => page(events)),
      http.get('*/api/v1/admin/bookings/summary', () =>
        HttpResponse.json({ error: 'admin access required' }, { status: 403 }),
      ),
    );
    renderApp('/admin');

    expect(
      await screen.findByText('You have no access to check-ins.'),
    ).toBeVisible();
    expect(card('Seats sold').getByText('80')).toBeVisible();
    expect(card('Sell-through').getByText('16%')).toBeVisible();
    expect(screen.getByRole('link', { name: 'Comedy hour' })).toBeVisible();
    expect(
      screen.queryByText('You have no access to this page.'),
    ).not.toBeInTheDocument();
  });

  it('offers a retry on the check-ins card when a summary read fails', async () => {
    let failures = 1;
    server.use(
      http.get('*/api/v1/admin/events', () => page(events)),
      http.get('*/api/v1/admin/bookings/summary', ({ request }) => {
        const id = new URL(request.url).searchParams.get('event_id');
        if (id === 'rock' && failures > 0) {
          failures -= 1;
          return HttpResponse.json({ error: 'bad' }, { status: 400 });
        }
        return summary(4);
      }),
    );
    renderApp('/admin');
    const user = userEvent.setup();

    expect(
      await screen.findByText('Check-ins could not be loaded.'),
    ).toBeVisible();
    expect(card('Seats sold').getByText('80')).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Try again' }));

    expect(await card('Check-ins').findByText('8')).toBeVisible();
  });

  it('says no access when the events read is refused', async () => {
    server.use(
      http.get('*/api/v1/admin/events', () =>
        HttpResponse.json({ error: 'admin access required' }, { status: 403 }),
      ),
    );
    renderApp('/admin');

    expect(await screen.findByText(/no access/)).toBeVisible();
    expect(screen.queryByText('Needs attention')).not.toBeInTheDocument();
  });

  it('offers a retry when the events read fails', async () => {
    let failures = 1;
    server.use(
      http.get('*/api/v1/admin/events', () => {
        if (failures > 0) {
          failures -= 1;
          return HttpResponse.json({ error: 'bad' }, { status: 400 });
        }
        return page([]);
      }),
    );
    renderApp('/admin');
    const user = userEvent.setup();

    expect(
      await screen.findByText('The overview could not be loaded.'),
    ).toBeVisible();
    expect(
      card('Check-ins').getByText('Check-ins could not be loaded.'),
    ).toBeVisible();
    expect(card('Check-ins').queryByText('0')).not.toBeInTheDocument();
    await user.click(screen.getAllByRole('button', { name: 'Try again' })[0]!);

    expect(await screen.findByText('No seats sold yet.')).toBeVisible();
    expect(card('Check-ins').getByText('0')).toBeVisible();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });
});
