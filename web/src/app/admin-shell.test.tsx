import { act, cleanup, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw/http';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { sessionStore } from '@/shared/session/sessionStore';
import { server } from '@/shared/testing/server';
import { TEST_USER_ID, testToken } from '@/shared/testing/token';
import { renderApp } from './testing/renderApp';

function eventRow(id: string, name: string) {
  return {
    event: {
      id,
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
}

async function settle() {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 30));
  });
}

function grantAdmin(adminUserIds = TEST_USER_ID) {
  sessionStore.signIn(testToken());
  server.use(
    http.get('*/config.json', () => HttpResponse.json({ adminUserIds })),
  );
}

describe('admin shell', () => {
  beforeEach(() => grantAdmin());

  it('collapses the sidebar to icons and remembers it after a reload', async () => {
    renderApp('/admin/products/new');
    const user = userEvent.setup();

    const navigation = await screen.findByRole('navigation', { name: 'Admin' });
    expect(within(navigation).queryByText('Sales')).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Collapse sidebar' }));

    expect(within(navigation).queryByText('Sales')).toBeNull();
    expect(
      within(navigation).getByRole('link', { name: 'Products' }),
    ).toHaveAttribute('aria-current', 'page');
    cleanup();

    renderApp('/admin/products/new');
    const reloaded = await screen.findByRole('navigation', { name: 'Admin' });
    expect(within(reloaded).queryByText('Sales')).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Expand sidebar' }));
    expect(within(reloaded).getByText('Sales')).toBeVisible();
  });

  it('opens the palette with Ctrl+K, filters, opens a choice and returns focus on Escape', async () => {
    const searched: string[] = [];
    server.use(
      http.get('*/api/v1/admin/events', ({ request }) => {
        const query = new URL(request.url).searchParams;
        searched.push(`${query.get('q')}:${query.get('limit')}`);
        return HttpResponse.json({
          data: [eventRow('event-jazz', 'Jazz night')],
          pagination: { limit: 8, offset: 0, total: 1, has_more: false },
        });
      }),
    );
    const { router } = renderApp('/admin/users');
    const user = userEvent.setup();
    const opener = await screen.findByRole('button', {
      name: /Search events and sections/,
    });
    opener.focus();

    await user.keyboard('{Control>}k{/Control}');
    const palette = await screen.findByRole('dialog', {
      name: 'Search the admin console',
    });
    const input = within(palette).getByRole('combobox');
    expect(input).toHaveFocus();
    expect(within(palette).getAllByRole('option')).toHaveLength(9);

    await user.type(input, 'jazz');
    expect(
      await within(palette).findByRole('option', { name: /Jazz night/ }),
    ).toBeVisible();
    expect(within(palette).queryByRole('option', { name: 'Users' })).toBeNull();
    expect(searched).toEqual(['jazz:8']);
    await user.keyboard('{Escape}');

    expect(screen.queryByRole('dialog')).toBeNull();
    expect(opener).toHaveFocus();

    await user.keyboard('{Meta>}k{/Meta}');
    const again = await screen.findByRole('dialog');
    await user.type(within(again).getByRole('combobox'), 'jazz');
    await within(again).findByRole('option', { name: /Jazz night/ });
    const refocused = vi.fn();
    opener.addEventListener('focus', refocused);
    await user.keyboard('{ArrowDown}{Enter}');
    await waitFor(() =>
      expect(router.state.location.pathname).toBe('/admin/events/event-jazz'),
    );
    expect(screen.queryByRole('dialog')).toBeNull();
    await settle();
    expect(refocused).not.toHaveBeenCalled();
    await waitFor(() => expect(screen.getByRole('main')).toHaveFocus());
  });

  it('encodes an event id that holds reserved characters in the path', async () => {
    server.use(
      http.get('*/api/v1/admin/events', () =>
        HttpResponse.json({
          data: [eventRow('a/b?c', 'Odd id night')],
          pagination: { limit: 8, offset: 0, total: 1, has_more: false },
        }),
      ),
      http.get('*/api/v1/admin/events/*', () =>
        HttpResponse.json({ error: 'not found' }, { status: 404 }),
      ),
    );
    const { router } = renderApp('/admin/users');
    const user = userEvent.setup();
    await screen.findByRole('navigation', { name: 'Admin' });

    await user.keyboard('{Control>}k{/Control}');
    await user.keyboard('odd');
    await screen.findByRole('option', { name: /Odd id night/ });
    await user.keyboard('{ArrowDown}{Enter}');

    await waitFor(() =>
      expect(router.state.location.pathname).toBe('/admin/events/a%2Fb%3Fc'),
    );
  });

  it('opens a section from the palette with Enter', async () => {
    const { router } = renderApp('/admin');
    const user = userEvent.setup();
    await screen.findByRole('navigation', { name: 'Admin' });

    const opener = screen.getByRole('button', {
      name: /Search events and sections/,
    });
    opener.focus();
    const refocused = vi.fn();
    opener.addEventListener('focus', refocused);

    await user.keyboard('{Control>}k{/Control}');
    await user.keyboard('stock{Enter}');

    await waitFor(() =>
      expect(router.state.location.pathname).toBe('/admin/inventory'),
    );
    await settle();
    expect(refocused).not.toHaveBeenCalled();
    await waitFor(() => expect(screen.getByRole('main')).toHaveFocus());
  });

  it('puts focus on the page after choosing the section already open', async () => {
    renderApp('/admin');
    const user = userEvent.setup();
    await screen.findByRole('navigation', { name: 'Admin' });

    await user.keyboard('{Control>}k{/Control}');
    await user.keyboard('overview{Enter}');

    await waitFor(() => expect(screen.getByRole('main')).toHaveFocus());
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('tabs from the skip link through the sidebar to the collapse button', async () => {
    renderApp('/admin');
    const user = userEvent.setup();
    await screen.findByRole('navigation', { name: 'Admin' });

    const order = [
      'Skip to content',
      'Tickets admin',
      'Overview',
      'Events',
      'New event',
      'Bookings',
      'Check-in',
      'Products',
      'Stock',
      'Users',
      'Analytics',
      'Collapse sidebar',
    ];
    for (const name of order) {
      await user.tab();
      expect(document.activeElement).toBe(
        screen.getAllByRole(name === 'Collapse sidebar' ? 'button' : 'link', {
          name,
        })[0],
      );
    }
  });

  it('moves focus to the main region from the skip link', async () => {
    renderApp('/admin');
    const user = userEvent.setup();
    await screen.findByRole('navigation', { name: 'Admin' });

    await user.tab();
    expect(screen.getByRole('link', { name: 'Skip to content' })).toHaveFocus();
    await user.keyboard('{Enter}');

    expect(screen.getByRole('main')).toHaveFocus();
  });
});

describe('admin shell without access', () => {
  it('renders the no-access state inside the shell', async () => {
    grantAdmin('someone-else');
    renderApp('/admin');

    expect(await screen.findByText(/no access/)).toBeVisible();
    expect(screen.getByRole('link', { name: 'View site' })).toBeVisible();
    expect(screen.queryByRole('navigation', { name: 'Admin' })).toBeNull();
    expect(
      screen.queryByRole('button', { name: /Search events and sections/ }),
    ).toBeNull();
  });

  it('renders the retry state inside the shell', async () => {
    sessionStore.signIn(testToken());
    server.use(
      http.get('*/config.json', () => new HttpResponse(null, { status: 502 })),
    );
    renderApp('/admin');

    expect(
      await screen.findByText('Your access could not be checked.'),
    ).toBeVisible();
    expect(screen.getByRole('button', { name: 'Try again' })).toBeVisible();
    expect(screen.getByRole('link', { name: 'View site' })).toBeVisible();
  });
});
