import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw/http';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { request } from '@/shared/api/http';
import { sessionStore } from '@/shared/session/sessionStore';
import { server } from '@/shared/testing/server';
import { testToken } from '@/shared/testing/token';
import { renderApp } from './testing/renderApp';

describe('session', () => {
  it('sends a rejected user to sign in and back to the same page', async () => {
    sessionStore.signIn(testToken());
    server.use(
      http.get('*/api/v1/private', () =>
        HttpResponse.json({ message: 'Unauthorized' }, { status: 401 }),
      ),
      http.post('*/api/v1/auth/login', async ({ request: incoming }) => {
        const body = (await incoming.json()) as { password: string };
        return body.password === 'right password'
          ? HttpResponse.json({ token: testToken() })
          : HttpResponse.json(
              { error: 'invalid email or password' },
              { status: 401 },
            );
      }),
    );
    const { router } = renderApp('/bookings?offset=20');
    const user = userEvent.setup();
    await screen.findByRole('heading', { name: 'My bookings' });

    await expect(
      request('/private', { schema: z.unknown() }),
    ).rejects.toMatchObject({ status: 401 });

    expect(await screen.findByText(/your session ended/i)).toBeVisible();
    await user.type(screen.getByLabelText('Email'), 'ana@example.com');
    await user.type(screen.getByLabelText('Password'), 'wrong');
    await user.click(screen.getByRole('button', { name: 'Sign in' }));
    expect(
      await screen.findByText('Email or password is incorrect.'),
    ).toBeVisible();

    await user.clear(screen.getByLabelText('Password'));
    await user.type(screen.getByLabelText('Password'), 'right password');
    await user.click(screen.getByRole('button', { name: 'Sign in' }));

    await screen.findByRole('heading', { name: 'My bookings' });
    expect(router.state.location.search).toBe('?offset=20');
  });

  it('keeps the destination when signing in or registering from the header', async () => {
    renderApp('/login?next=%2Fbookings');
    const header = within(await screen.findByRole('banner'));

    expect(header.getByRole('link', { name: 'Sign in' })).toHaveAttribute(
      'href',
      '/login?next=%2Fbookings',
    );
    expect(header.getByRole('link', { name: 'Register' })).toHaveAttribute(
      'href',
      '/register?next=%2Fbookings',
    );
  });

  it('drops cached data on sign out', async () => {
    sessionStore.signIn(testToken());
    const { client } = renderApp('/bookings');
    client.setQueryData(['private'], 'cached');

    await userEvent.click(
      await screen.findByRole('button', { name: 'Sign out' }),
    );

    expect(client.getQueryData(['private'])).toBeUndefined();
    expect(sessionStore.token()).toBeNull();
  });
});
