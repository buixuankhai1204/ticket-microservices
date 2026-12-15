import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw/http';
import { describe, expect, it } from 'vitest';
import { sessionStore } from '@/shared/session/sessionStore';
import { server } from '@/shared/testing/server';
import { TEST_USER_ID, testToken } from '@/shared/testing/token';
import { renderApp } from './testing/renderApp';

describe('admin area', () => {
  it('shows the grouped console navigation and current section', async () => {
    sessionStore.signIn(testToken());
    server.use(
      http.get('*/config.json', () =>
        HttpResponse.json({ adminUserIds: TEST_USER_ID }),
      ),
    );
    renderApp('/admin/products/new');

    const navigation = within(
      await screen.findByRole('navigation', { name: 'Admin' }),
    );

    expect(navigation.getByRole('link', { name: 'Overview' })).toHaveAttribute(
      'href',
      '/admin',
    );
    expect(navigation.getByRole('link', { name: 'Events' })).toBeVisible();
    expect(navigation.getByText('Sales')).toBeVisible();
    expect(navigation.getByText('Catalog')).toBeVisible();
    expect(navigation.getByText('People')).toBeVisible();
    expect(navigation.getByText('Insights')).toBeVisible();
    expect(navigation.getByRole('link', { name: 'Bookings' })).toHaveAttribute(
      'href',
      '/admin/bookings',
    );
    expect(navigation.getByRole('link', { name: 'Check-in' })).toHaveAttribute(
      'href',
      '/admin/check-in',
    );
    expect(navigation.getByRole('link', { name: 'Products' })).toHaveAttribute(
      'aria-current',
      'page',
    );
    const breadcrumbs = within(
      screen.getByRole('navigation', { name: 'Breadcrumb' }),
    );
    expect(breadcrumbs.getByRole('link', { name: 'Admin' })).toHaveAttribute(
      'href',
      '/admin',
    );
    expect(breadcrumbs.getByText('Products')).toHaveAttribute(
      'aria-current',
      'page',
    );
    expect(screen.getByRole('link', { name: 'View site' })).toHaveAttribute(
      'href',
      '/',
    );
  });

  it('opens the compact menu and restores focus after Escape', async () => {
    sessionStore.signIn(testToken());
    server.use(
      http.get('*/config.json', () =>
        HttpResponse.json({ adminUserIds: TEST_USER_ID }),
      ),
    );
    renderApp('/admin');
    const user = userEvent.setup();
    const trigger = await screen.findByRole('button', { name: 'Admin menu' });

    expect(trigger).toHaveClass('md:hidden');
    await user.click(trigger);

    const dialog = await screen.findByRole('dialog', { name: 'Admin menu' });
    const menu = within(dialog);
    expect(dialog).toHaveFocus();
    await user.tab();
    expect(menu.getByRole('link', { name: 'Overview' })).toHaveFocus();
    await user.tab({ shift: true });
    expect(menu.getByRole('link', { name: 'Analytics' })).toHaveFocus();
    await user.keyboard('{Escape}');

    expect(screen.queryByRole('dialog', { name: 'Admin menu' })).toBeNull();
    expect(trigger).toHaveFocus();
  });

  it.each([
    ['someone else', 'other-id', false],
    ['a listed admin', ` other-id , ${TEST_USER_ID.toUpperCase()} `, true],
  ])('is open to %s: %s', async (_, adminUserIds, allowed) => {
    sessionStore.signIn(testToken());
    server.use(
      http.get('*/config.json', () => HttpResponse.json({ adminUserIds })),
    );
    renderApp('/admin');

    if (allowed) {
      expect(
        await screen.findByRole('navigation', { name: 'Admin' }),
      ).toBeVisible();
      expect(screen.getByRole('link', { name: 'View site' })).toBeVisible();
    } else {
      expect(await screen.findByText(/no access/)).toBeVisible();
      expect(
        screen.queryByRole('link', { name: 'Admin' }),
      ).not.toBeInTheDocument();
    }
  });

  it('offers a retry when the access list cannot be loaded', async () => {
    sessionStore.signIn(testToken());
    let requests = 0;
    server.use(
      http.get('*/config.json', () => {
        requests += 1;
        return requests === 1
          ? new HttpResponse(null, { status: 502 })
          : HttpResponse.json({ adminUserIds: TEST_USER_ID });
      }),
    );
    renderApp('/admin');
    const user = userEvent.setup();

    expect(
      await screen.findByText('Your access could not be checked.'),
    ).toBeVisible();
    expect(screen.queryByText(/no access/)).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Try again' }));

    expect(
      await screen.findByRole('navigation', { name: 'Admin' }),
    ).toBeVisible();
  });
});
