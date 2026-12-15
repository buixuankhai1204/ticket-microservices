import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw/http';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { sessionStore } from '@/shared/session/sessionStore';
import { server } from '@/shared/testing/server';
import { TEST_USER_ID, testToken } from '@/shared/testing/token';
import { renderApp } from './testing/renderApp';

const EVENT_ID = 'bbbbbbbb-2222-4222-8222-222222222222';

function booking(id: string, seats: number, status = 'confirmed') {
  return {
    id,
    user_id: '=cmd|calc',
    event_id: EVENT_ID,
    seat_ids: Array.from({ length: seats }, (_, index) => `seat-${index}`),
    status,
    failure_reason: null,
    hold_expires_at: null,
    subtotal_minor: seats * 1000,
    total_minor: -seats,
    discount: null,
    created_at: '2030-06-01T12:00:00Z',
    updated_at: '2030-06-01T12:05:00Z',
    cancelled_by: null,
    cancel_note: null,
    checked_in_at: null,
    checked_in_by: null,
  };
}

const rows = [
  booking('booking-a', 3),
  booking('booking-b', 1),
  booking('booking-c', 2),
];

function page(data: object[]) {
  return HttpResponse.json({
    data,
    pagination: { limit: 20, offset: 0, total: data.length, has_more: false },
  });
}

const bookingIds = () =>
  screen
    .getAllByRole('button', { name: /^booking-/ })
    .map((button) => button.textContent);

describe('admin tables', () => {
  beforeEach(() => {
    URL.createObjectURL = () => 'blob:test';
    URL.revokeObjectURL = () => undefined;
    sessionStore.signIn(testToken());
    server.use(
      http.get('*/config.json', () =>
        HttpResponse.json({ adminUserIds: TEST_USER_ID }),
      ),
      http.get('*/api/v1/events', () =>
        HttpResponse.json({
          data: [],
          pagination: { limit: 100, offset: 0, total: 0, has_more: false },
        }),
      ),
    );
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('sorts the loaded page from a header by click or keyboard and keeps it in the URL', async () => {
    server.use(http.get('*/api/v1/admin/bookings', () => page(rows)));
    const { router } = renderApp('/admin/bookings?status=confirmed');
    const user = userEvent.setup();
    await screen.findByRole('button', { name: 'booking-a' });
    expect(bookingIds()).toEqual(['booking-a', 'booking-b', 'booking-c']);

    const seats = screen.getByRole('button', { name: /^Seats/ });
    await user.click(seats);
    expect(bookingIds()).toEqual(['booking-b', 'booking-c', 'booking-a']);
    expect(screen.getByText('Sorted within this page')).toBeVisible();
    expect(screen.getByRole('columnheader', { name: /Seats/ })).toHaveAttribute(
      'aria-sort',
      'ascending',
    );
    expect(router.state.location.search).toBe('?status=confirmed&sort=seats');

    seats.focus();
    await user.keyboard('{Enter}');
    expect(bookingIds()).toEqual(['booking-a', 'booking-c', 'booking-b']);
    expect(router.state.location.search).toBe('?status=confirmed&sort=-seats');

    await user.keyboard(' ');
    expect(router.state.location.search).toBe('?status=confirmed');
    expect(screen.queryByText('Sorted within this page')).toBeNull();
  });

  it('restores sort, filters and page from the URL and keeps the page when the sort changes', async () => {
    const requests: URLSearchParams[] = [];
    server.use(
      http.get('*/api/v1/admin/bookings', ({ request }) => {
        requests.push(new URL(request.url).searchParams);
        return HttpResponse.json({
          data: rows,
          pagination: { limit: 20, offset: 20, total: 23, has_more: false },
        });
      }),
    );
    const { router } = renderApp(
      '/admin/bookings?status=confirmed&sort=-seats&offset=20',
    );
    const user = userEvent.setup();
    await screen.findByRole('button', { name: 'booking-a' });

    expect(bookingIds()).toEqual(['booking-a', 'booking-c', 'booking-b']);
    expect(screen.getByRole('columnheader', { name: /Seats/ })).toHaveAttribute(
      'aria-sort',
      'descending',
    );
    expect(requests[0]?.get('offset')).toBe('20');
    expect(requests[0]?.get('status')).toBe('confirmed');
    expect(requests[0]?.has('sort')).toBe(false);

    await user.click(screen.getByRole('button', { name: /^Total/ }));
    expect(router.state.location.search).toBe(
      '?status=confirmed&sort=total&offset=20',
    );
  });

  it('offers to clear the filters when none match and says what to do when nothing exists', async () => {
    server.use(http.get('*/api/v1/admin/bookings', () => page([])));
    const { router } = renderApp('/admin/bookings?status=held');
    const user = userEvent.setup();

    expect(
      await screen.findByText('No bookings match these filters.'),
    ).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Clear filters' }));

    expect(await screen.findByText('No bookings to show.')).toBeVisible();
    expect(
      screen.getByText('Bookings appear here once a customer books seats.'),
    ).toBeVisible();
    expect(router.state.location.search).toBe('');
  });

  it('ignores a sort key no column offers', async () => {
    server.use(http.get('*/api/v1/admin/bookings', () => page(rows)));
    renderApp('/admin/bookings?sort=booking');
    await screen.findByRole('button', { name: 'booking-a' });

    expect(bookingIds()).toEqual(['booking-a', 'booking-b', 'booking-c']);
    expect(screen.queryByText('Sorted within this page')).toBeNull();
    for (const name of [/^Booking/, /^Customer/]) {
      const header = screen.getByRole('columnheader', { name });
      expect(within(header).queryByRole('button')).toBeNull();
      expect(header).not.toHaveAttribute('aria-sort');
    }
  });

  it('marks select all as partly checked while only some rows are chosen', async () => {
    server.use(http.get('*/api/v1/admin/bookings', () => page(rows)));
    renderApp('/admin/bookings');
    const user = userEvent.setup();
    await screen.findByRole('button', { name: 'booking-a' });
    const all = screen.getByRole('checkbox', { name: /^Select all/ });
    expect(all).not.toBePartiallyChecked();

    await user.click(
      screen.getByRole('checkbox', { name: 'Select booking booking-a' }),
    );
    expect(all).toBePartiallyChecked();

    await user.click(all);
    expect(all).toBeChecked();
    expect(all).not.toBePartiallyChecked();
  });

  it('hides selection and Export CSV while the previous query is still showing', async () => {
    server.use(
      http.get('*/api/v1/admin/bookings', async ({ request }) => {
        if (new URL(request.url).searchParams.has('status')) {
          await new Promise((resolve) => setTimeout(resolve, 300));
          return page(rows.slice(0, 1));
        }
        return page(rows);
      }),
    );
    renderApp('/admin/bookings');
    const user = userEvent.setup();
    await screen.findByRole('button', { name: 'booking-a' });
    await user.click(
      screen.getByRole('checkbox', { name: 'Select booking booking-c' }),
    );
    expect(screen.getByRole('button', { name: 'Export CSV' })).toBeVisible();

    await user.click(screen.getByRole('radio', { name: 'Confirmed' }));

    expect(screen.getByLabelText('Loading bookings')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Export CSV' })).toBeNull();
    expect(screen.queryByText('1 selected')).toBeNull();
    expect(
      screen.getByRole('checkbox', { name: /^Select all/ }),
    ).toBeDisabled();
    expect(await screen.findByText('1 booking')).toBeVisible();
    expect(screen.queryByText('1 selected')).toBeNull();
  });

  it('removes a filter chip, refetches and shows the result count', async () => {
    const statuses: (string | null)[] = [];
    server.use(
      http.get('*/api/v1/admin/bookings', ({ request }) => {
        const status = new URL(request.url).searchParams.get('status');
        statuses.push(status);
        return page(status ? rows.slice(0, 1) : rows);
      }),
    );
    const { router } = renderApp('/admin/bookings?status=confirmed');
    const user = userEvent.setup();

    expect(await screen.findByText('1 booking')).toBeVisible();
    await user.click(
      screen.getByRole('checkbox', { name: 'Select booking booking-a' }),
    );
    expect(screen.getByText('1 selected')).toBeVisible();
    await user.click(
      screen.getByRole('button', { name: 'Remove filter Status: Confirmed' }),
    );

    expect(await screen.findByText('3 bookings')).toBeVisible();
    expect(screen.queryByText('1 selected')).toBeNull();
    expect(router.state.location.search).toBe('');
    expect(statuses).toEqual(['confirmed', null]);
  });

  it('exports only the selected loaded rows as CSV with formulas quoted and numbers bare', async () => {
    server.use(http.get('*/api/v1/admin/bookings', () => page(rows)));
    let blob: Blob | undefined;
    const downloads: string[] = [];
    const click = vi
      .spyOn(HTMLAnchorElement.prototype, 'click')
      .mockImplementation(function (this: HTMLAnchorElement) {
        downloads.push(this.download);
      });
    URL.createObjectURL = (made: Blob) => {
      blob = made;
      return 'blob:test';
    };
    renderApp('/admin/bookings');
    const user = userEvent.setup();
    await screen.findByRole('button', { name: 'booking-a' });

    expect(screen.queryByRole('button', { name: 'Export CSV' })).toBeNull();
    await user.click(
      screen.getByRole('checkbox', { name: 'Select booking booking-c' }),
    );
    expect(screen.getByText('1 selected')).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Export CSV' }));

    await waitFor(() => expect(blob).toBeDefined());
    expect(click).toHaveBeenCalledOnce();
    expect(downloads).toEqual(['bookings.csv']);
    const lines = (await blob!.text()).split('\r\n');
    expect(lines).toHaveLength(2);
    expect(lines[1]).toContain(`"'=cmd|calc"`);
    expect(lines[1]).toContain(',2,-2,');
    expect(lines[1]).not.toContain('booking-a');
  });

  it('keeps the header while loading and shows an empty and an error state', async () => {
    let mode: 'slow' | 'empty' = 'slow';
    server.use(
      http.get('*/api/v1/admin/bookings', async () => {
        if (mode === 'slow') {
          await new Promise((resolve) => setTimeout(resolve, 200));
          mode = 'empty';
          return page([]);
        }
        return page([]);
      }),
    );
    renderApp('/admin/bookings');

    const table = await screen.findByRole('table', { name: 'Bookings' });
    expect(
      within(table).getByRole('columnheader', { name: /Seats/ }),
    ).toBeVisible();
    expect(screen.getByLabelText('Loading bookings')).toBeInTheDocument();
    expect(await screen.findByText('No bookings to show.')).toBeVisible();
    expect(
      within(table).getByRole('columnheader', { name: /Seats/ }),
    ).toBeVisible();
  });

  it('shows an error inside the table with its header in place', async () => {
    server.use(
      http.get('*/api/v1/admin/bookings', () =>
        HttpResponse.json({ error: 'boom' }, { status: 500 }),
      ),
    );
    renderApp('/admin/bookings');

    const table = await screen.findByRole('table', { name: 'Bookings' });
    expect(await within(table).findByRole('alert')).toBeVisible();
    expect(
      within(table).getByRole('columnheader', { name: /Seats/ }),
    ).toBeVisible();
  });
});
