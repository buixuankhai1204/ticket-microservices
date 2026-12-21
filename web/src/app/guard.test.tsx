import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw/http';
import { describe, expect, it } from 'vitest';
import { emptyMembershipHandlers } from '@/features/membership/testing/membership';
import { sessionStore } from '@/shared/session/sessionStore';
import { server } from '@/shared/testing/server';
import { TEST_USER_ID, testToken } from '@/shared/testing/token';
import { renderApp } from './testing/renderApp';

describe('protected pages', () => {
  it('goes home on sign out and asks for sign in on the next visit', async () => {
    sessionStore.signIn(testToken());
    server.use(
      http.get('*/api/v1/users/:id', () =>
        HttpResponse.json({ id: TEST_USER_ID, email: 'ana@example.com' }),
      ),
      ...emptyMembershipHandlers(),
    );
    const { router } = renderApp('/profile');
    const user = userEvent.setup();
    expect(await screen.findByText(TEST_USER_ID)).toBeVisible();

    await user.click(screen.getByRole('button', { name: 'Sign out' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/'));

    await user.click(
      within(screen.getByRole('navigation', { name: 'Main' })).getByRole(
        'link',
        { name: 'My tickets' },
      ),
    );
    expect(
      await screen.findByRole('heading', { name: 'Sign in' }),
    ).toBeVisible();
    expect(router.state.location.search).toBe('?next=%2Fbookings');
  });
});
