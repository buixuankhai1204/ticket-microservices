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

function row(id: string, name: string, days: number, status = 'on_sale') {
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
    seats: { capacity: 100, available: 71, reserved: 0, booked: 29 },
  };
}

function page(
  data: ReturnType<typeof row>[],
  total = data.length,
  offset = 0,
  limit = 20,
) {
  return HttpResponse.json({
    data,
    pagination: { limit, offset, total, has_more: offset + limit < total },
  });
}

describe('admin overview', () => {
  beforeEach(() => {
    sessionStore.signIn(testToken());
    server.use(
      http.get('*/config.json', () =>
        HttpResponse.json({ adminUserIds: TEST_USER_ID }),
      ),
    );
  });

  it('shows the count per status, the coming week and what needs attention', async () => {
    server.use(
      http.get('*/api/v1/admin/events', ({ request }) => {
        const query = new URL(request.url).searchParams;
        if (query.get('when') === 'upcoming') {
          return query.get('offset') === '0'
            ? page([row('far', 'Winter gala', 8)], 101, 0, 100)
            : page([row('soon', 'Jazz night', 2)], 101, 100, 100);
        }
        switch (query.get('status')) {
          case 'draft':
            return page([row('draft-1', 'Secret show', 30, 'draft')], 23);
          case 'paused':
            return page([row('paused-1', 'Comedy hour', 40, 'paused')]);
          case 'on_sale':
            return page([], 12);
          default:
            return page([], 4);
        }
      }),
    );
    renderApp('/admin');

    const soon = within(
      await screen.findByRole('table', { name: 'Next 7 days' }),
    );
    expect(soon.getByRole('link', { name: 'Jazz night' })).toHaveAttribute(
      'href',
      '/admin/events/soon',
    );
    expect(soon.getByText('29% sold')).toBeVisible();
    expect(soon.queryByText('Winter gala')).not.toBeInTheDocument();

    const count = (label: string) =>
      screen.getByRole('link', { name: label }).closest('dt')
        ?.nextElementSibling;
    expect(count('On sale')).toHaveTextContent('12');
    expect(count('Paused')).toHaveTextContent('1');
    expect(count('Draft')).toHaveTextContent('23');
    expect(count('Cancelled')).toHaveTextContent('4');

    const attention = within(
      screen.getByRole('region', { name: 'Needs attention' }),
    );
    expect(attention.getByRole('link', { name: 'Secret show' })).toBeVisible();
    expect(attention.getByRole('link', { name: 'Comedy hour' })).toBeVisible();
    expect(
      attention.getByRole('link', { name: 'View all 23 draft events' }),
    ).toHaveAttribute('href', '/admin/events?status=draft');
    expect(
      attention.queryByRole('link', { name: /paused events/ }),
    ).not.toBeInTheDocument();
  });

  it('keeps what loaded after a failure and retries the rest', async () => {
    let failures = 1;
    server.use(
      http.get('*/api/v1/admin/events', ({ request }) => {
        const query = new URL(request.url).searchParams;
        if (query.get('status') === 'draft' && failures > 0) {
          failures -= 1;
          return HttpResponse.json({ error: 'boom' }, { status: 500 });
        }
        return page([]);
      }),
    );
    renderApp('/admin');
    const user = userEvent.setup();

    expect(
      await screen.findByText('Parts of the overview could not be loaded.'),
    ).toBeVisible();
    expect(screen.getByText('Unavailable')).toBeVisible();
    expect(screen.getByText('No events in the next 7 days.')).toBeVisible();
    expect(
      screen.queryByText('No drafts or paused events.'),
    ).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Try again' }));

    expect(
      await screen.findByText('No drafts or paused events.'),
    ).toBeVisible();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('says the coming week failed when one page fails, then retries it', async () => {
    let failures = 1;
    server.use(
      http.get('*/api/v1/admin/events', ({ request }) => {
        const query = new URL(request.url).searchParams;
        if (query.get('when') !== 'upcoming') {
          return page([]);
        }
        if (query.get('offset') === '0') {
          return page([row('far', 'Winter gala', 8)], 101, 0, 100);
        }
        if (failures > 0) {
          failures -= 1;
          return HttpResponse.json({ error: 'boom' }, { status: 500 });
        }
        return page([row('soon', 'Jazz night', 2)], 101, 100, 100);
      }),
    );
    renderApp('/admin');
    const user = userEvent.setup();
    const week = within(
      await screen.findByRole('region', { name: 'Next 7 days' }),
    );

    expect(
      await week.findByText('The next 7 days could not be loaded.'),
    ).toBeVisible();
    expect(screen.getAllByRole('alert')).toHaveLength(1);
    await user.click(week.getByRole('button', { name: 'Try again' }));

    expect(await week.findByRole('link', { name: 'Jazz night' })).toBeVisible();
    expect(week.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('stops reading upcoming events at the cap and says so', async () => {
    const offsets: number[] = [];
    server.use(
      http.get('*/api/v1/admin/events', ({ request }) => {
        const query = new URL(request.url).searchParams;
        if (query.get('when') !== 'upcoming') {
          return page([]);
        }
        const offset = Number(query.get('offset'));
        offsets.push(offset);
        return page(
          [row(`event-${offset}`, `Show ${offset}`, 2)],
          612,
          offset,
          100,
        );
      }),
    );
    renderApp('/admin');

    expect(
      await screen.findByText(/Only the first 500 of 612 upcoming events/),
    ).toBeVisible();
    expect(offsets.sort((a, b) => a - b)).toEqual([0, 100, 200, 300, 400]);
    expect(screen.getByRole('link', { name: 'Show 400' })).toBeVisible();
  });

  it('says no access when the service refuses the caller', async () => {
    server.use(
      http.get('*/api/v1/admin/events', () =>
        HttpResponse.json({ error: 'admin access required' }, { status: 403 }),
      ),
    );
    renderApp('/admin');

    expect(await screen.findByText(/no access/)).toBeVisible();
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
    expect(screen.queryByText('Needs attention')).not.toBeInTheDocument();
  });
});
