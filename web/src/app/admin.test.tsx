import { screen } from '@testing-library/react';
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
});
