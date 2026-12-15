import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw/http';
import { beforeEach, describe, expect, it } from 'vitest';
import { sessionStore } from '@/shared/session/sessionStore';
import { server } from '@/shared/testing/server';
import { TEST_USER_ID, testToken } from '@/shared/testing/token';
import { renderApp } from './testing/renderApp';

function eventPage(offset: number, total: number, name = 'Jazz night') {
  const row = {
    event: {
      id: 'event-1',
      name,
      description: '',
      venue: 'Main hall',
      starts_at: '2030-07-01T18:00:00Z',
      ends_at: '2030-07-01T21:00:00Z',
      created_at: '2030-06-01T12:00:00Z',
      status: 'on_sale',
      cancel_reason: null,
    },
    seats: { capacity: 100, available: 40, reserved: 0, booked: 60 },
  };
  return HttpResponse.json({
    data: total === 0 ? [] : [row],
    pagination: { limit: 20, offset, total, has_more: offset + 20 < total },
  });
}

describe('admin events list', () => {
  beforeEach(() => {
    sessionStore.signIn(testToken());
    server.use(
      http.get('*/config.json', () =>
        HttpResponse.json({ adminUserIds: TEST_USER_ID }),
      ),
    );
  });

  it('keeps the tab, search, period and page in the URL and the request', async () => {
    let listed = new URLSearchParams();
    server.use(
      http.get('*/api/v1/admin/events', ({ request }) => {
        const query = new URL(request.url).searchParams;
        if (query.get('limit') === '1') {
          return eventPage(0, query.get('status') === 'paused' ? 3 : 25);
        }
        listed = query;
        return eventPage(Number(query.get('offset')), 25);
      }),
    );
    const { router } = renderApp('/admin/events?status=bogus&when=soon');
    const user = userEvent.setup();

    expect(
      await screen.findByRole('progressbar', {
        name: 'Tickets sold for Jazz night',
      }),
    ).toHaveAttribute('value', '60');
    expect(screen.getByText('60 / 100')).toBeVisible();
    expect(screen.getByRole('link', { name: 'Jazz night' })).toHaveAttribute(
      'href',
      '/admin/events/event-1',
    );
    expect(Object.fromEntries(listed)).toEqual({ limit: '20', offset: '0' });

    await user.click(screen.getByRole('button', { name: 'Next' }));
    await waitFor(() => expect(listed.get('offset')).toBe('20'));
    expect(router.state.location.search).toContain('offset=20');

    expect(screen.getByRole('radio', { name: 'All (25)' })).toBeChecked();
    await user.click(screen.getByRole('radio', { name: 'Paused (3)' }));
    await waitFor(() => expect(listed.get('status')).toBe('paused'));
    expect(listed.get('offset')).toBe('0');
    expect(router.state.location.search).not.toContain('offset');

    await user.keyboard('/');
    expect(
      screen.getByRole('searchbox', { name: 'Search by name' }),
    ).toHaveFocus();
    await user.keyboard(' jazz ');
    await waitFor(() => expect(listed.get('q')).toBe('jazz'));
    expect(screen.getByRole('searchbox')).toHaveValue(' jazz ');

    await user.selectOptions(screen.getByLabelText('When'), 'upcoming');
    await waitFor(() => expect(listed.get('when')).toBe('upcoming'));
    expect(
      Object.fromEntries(new URLSearchParams(router.state.location.search)),
    ).toMatchObject({ status: 'paused', q: 'jazz', when: 'upcoming' });

    await router.navigate('/admin/events?q=rock');
    await waitFor(() => expect(listed.get('q')).toBe('rock'));
    expect(screen.getByRole('searchbox')).toHaveValue('rock');
  });

  it('shows loading, then a retry after a failure, then clears an empty search', async () => {
    let failures = 1;
    server.use(
      http.get('*/api/v1/admin/events', ({ request }) => {
        const query = new URL(request.url).searchParams;
        if (query.get('limit') !== '1' && failures > 0) {
          failures -= 1;
          return HttpResponse.json({ error: 'boom' }, { status: 500 });
        }
        return eventPage(0, query.has('q') ? 0 : 1);
      }),
    );
    const { router } = renderApp('/admin/events?q=opera');
    const user = userEvent.setup();

    expect(await screen.findByLabelText('Loading events')).toBeInTheDocument();
    await user.click(await screen.findByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('No events match.')).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Clear filters' }));

    expect(await screen.findByText('Jazz night')).toBeVisible();
    expect(router.state.location.search).toBe('');
    expect(screen.getByRole('searchbox')).toHaveValue('');
  });

  it('shortens a long search in its chip and keeps the full text in the remove button', async () => {
    const query = 'A very long search about opera and ballet nights';
    server.use(
      http.get('*/api/v1/admin/events', ({ request }) => {
        const params = new URL(request.url).searchParams;
        return eventPage(0, params.get('limit') === '1' ? 0 : 1);
      }),
    );
    renderApp(`/admin/events?q=${encodeURIComponent(query)}`);

    const chip = await screen.findByRole('button', {
      name: `Remove filter Search: ${query}`,
    });
    expect(chip.textContent).toMatch(/^Search: .{24}…×$/);
    expect(chip).toHaveAttribute('title', `Search: ${query}`);
  });

  it('says no access when the service refuses the caller', async () => {
    server.use(
      http.get('*/api/v1/admin/events', () =>
        HttpResponse.json({ error: 'admin access required' }, { status: 403 }),
      ),
    );
    renderApp('/admin/events');

    expect(await screen.findByText(/no access/)).toBeVisible();
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
    expect(screen.queryByRole('radio')).not.toBeInTheDocument();
  });
});
