import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw/http';
import { beforeEach, describe, expect, it } from 'vitest';
import { sessionStore } from '@/shared/session/sessionStore';
import { server } from '@/shared/testing/server';
import { TEST_USER_ID, testToken } from '@/shared/testing/token';
import { renderApp } from './testing/renderApp';

describe('user list', () => {
  beforeEach(() => {
    sessionStore.signIn(testToken());
    server.use(
      http.get('*/config.json', () =>
        HttpResponse.json({ adminUserIds: TEST_USER_ID }),
      ),
    );
  });

  it('pages through users', async () => {
    server.use(
      http.get('*/api/v1/users', ({ request }) => {
        const offset = Number(new URL(request.url).searchParams.get('offset'));
        return HttpResponse.json({
          data: [{ id: `user-${offset}`, email: `at-${offset}@example.com` }],
          pagination: {
            limit: 20,
            offset,
            total: 21,
            has_more: offset === 0,
          },
        });
      }),
    );
    const { router } = renderApp('/admin/users');

    expect(await screen.findByText('at-0@example.com')).toBeVisible();
    expect(
      screen.getByRole('link', { name: 'Registration of at-0@example.com' }),
    ).toHaveAttribute('href', '/admin/analytics?user=user-0');
    await userEvent.click(screen.getByRole('button', { name: 'Next' }));

    expect(await screen.findByText('at-20@example.com')).toBeVisible();
    expect(router.state.location.search).toBe('?offset=20');
  });

  it('says no access when the service refuses the caller', async () => {
    server.use(
      http.get('*/api/v1/users', () =>
        HttpResponse.json({ error: 'admin access required' }, { status: 403 }),
      ),
    );
    renderApp('/admin/users');

    expect(await screen.findByText(/no access/)).toBeVisible();
  });
});
