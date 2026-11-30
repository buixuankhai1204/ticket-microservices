import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw/http';
import { describe, expect, it } from 'vitest';
import { sessionStore } from '@/shared/session/sessionStore';
import { server } from '@/shared/testing/server';
import { testToken } from '@/shared/testing/token';
import { renderApp } from './testing/renderApp';

describe('registration', () => {
  it('shows what the server refuses, then signs the new user in', async () => {
    const attempts: string[] = [];
    server.use(
      http.get('*/api/v1/events', () =>
        HttpResponse.json({
          data: [],
          pagination: { limit: 20, offset: 0, total: 0, has_more: false },
        }),
      ),
      http.post('*/api/v1/auth/register', async ({ request }) => {
        const body = (await request.json()) as { email: string };
        attempts.push(body.email);
        return body.email === 'taken@example.com'
          ? HttpResponse.json(
              { error: 'email already exists' },
              { status: 400 },
            )
          : HttpResponse.json(
              { id: 'user-2', email: body.email },
              { status: 201 },
            );
      }),
      http.post('*/api/v1/auth/login', () =>
        HttpResponse.json({ token: testToken({ email: 'new@example.com' }) }),
      ),
    );
    const { router } = renderApp('/register');
    const user = userEvent.setup();
    const email = await screen.findByLabelText('Email');
    const password = screen.getByLabelText('Password');
    const submit = screen.getByRole('button', { name: 'Create account' });

    await user.type(email, 'taken@example.com');
    await user.type(password, 'short');
    await user.click(submit);
    expect(password).toHaveAccessibleDescription(/8 to 128 characters/);
    expect(password).toBeInvalid();
    expect(attempts).toEqual([]);

    await user.type(password, ' but long enough');
    await user.click(submit);
    expect(await screen.findByText('Email already exists.')).toBeVisible();

    await user.clear(email);
    await user.type(email, ' new@example.com ');
    await user.click(submit);

    expect(await screen.findByText('new@example.com')).toBeVisible();
    await waitFor(() => expect(router.state.location.pathname).toBe('/'));
    expect(attempts.at(-1)).toBe('new@example.com');
    expect(sessionStore.token()).not.toBeNull();
  });
});
