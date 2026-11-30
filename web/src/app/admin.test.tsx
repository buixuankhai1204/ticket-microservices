import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw/http';
import { describe, expect, it } from 'vitest';
import { sessionStore } from '@/shared/session/sessionStore';
import { server } from '@/shared/testing/server';
import { TEST_USER_ID, testToken } from '@/shared/testing/token';
import { renderApp } from './testing/renderApp';

describe('admin area', () => {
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
      expect(screen.getByRole('link', { name: 'Admin' })).toBeVisible();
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
