import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw/http';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  emptyMembershipHandlers,
  testMembership,
  testStarTransaction,
} from '@/features/membership/testing/membership';
import { sessionStore } from '@/shared/session/sessionStore';
import { server } from '@/shared/testing/server';
import { TEST_USER_ID, testToken } from '@/shared/testing/token';
import { renderApp } from './testing/renderApp';

describe('membership on the profile page', () => {
  beforeEach(() => {
    sessionStore.signIn(testToken());
    server.use(
      http.get('*/api/v1/users/:id', () =>
        HttpResponse.json({ id: TEST_USER_ID, email: 'ana@example.com' }),
      ),
    );
  });

  it('shows tier, balance, progress and a newest-first history that pages', async () => {
    server.use(
      http.get('*/api/v1/membership', () =>
        HttpResponse.json(
          testMembership({
            tier: 'silver',
            balance: 8,
            qualifying_stars: 12,
            next_tier: { tier: 'gold', stars_needed: 13 },
            max_discount_percent: 10,
          }),
        ),
      ),
      http.get('*/api/v1/membership/transactions', ({ request }) => {
        const offset = Number(new URL(request.url).searchParams.get('offset'));
        const data =
          offset === 0
            ? [
                testStarTransaction({ id: 'a', kind: 'redeemed', stars: -10 }),
                testStarTransaction({ id: 'b', kind: 'earned', stars: 1 }),
              ]
            : [testStarTransaction({ id: 'c', kind: 'revoked', stars: -1 })];
        return HttpResponse.json({
          data,
          pagination: { limit: 20, offset, total: 21, has_more: offset === 0 },
        });
      }),
    );
    const { router } = renderApp('/profile');

    const card = await screen.findByRole('region', { name: 'Membership' });
    expect(within(card).getByText('Silver')).toBeVisible();
    expect(within(card).getByText('8')).toBeVisible();
    expect(
      within(card).getByText('13 more stars to reach Gold.'),
    ).toBeVisible();
    const spent = await screen.findByRole('row', {
      name: /Spent on a discount -10/,
    });
    const earned = screen.getByRole('row', {
      name: /Earned from a confirmed booking \+1/,
    });
    expect(spent.compareDocumentPosition(earned)).toBe(
      Node.DOCUMENT_POSITION_FOLLOWING,
    );

    await userEvent.click(screen.getByRole('button', { name: 'Next' }));

    expect(
      await screen.findByText('Taken back after a cancellation'),
    ).toBeVisible();
    expect(router.state.location.search).toBe('?offset=20');
  });

  it('says the top tier is reached and invites a first booking when there is no history', async () => {
    server.use(
      http.get('*/api/v1/membership', () =>
        HttpResponse.json(
          testMembership({ tier: 'platinum', next_tier: null }),
        ),
      ),
      ...emptyMembershipHandlers(),
    );
    renderApp('/profile');

    expect(
      await screen.findByText('You have reached the highest tier.'),
    ).toBeVisible();
    expect(await screen.findByText('No stars yet')).toBeVisible();
  });

  it('shows an error when the membership cannot be read and retries it', async () => {
    let calls = 0;
    server.use(
      http.get('*/api/v1/membership', () => {
        calls += 1;
        return calls === 1
          ? HttpResponse.json({ error: 'slow down' }, { status: 429 })
          : HttpResponse.json(testMembership({ balance: 3 }));
      }),
      ...emptyMembershipHandlers(),
    );
    renderApp('/profile');

    expect(
      await screen.findByText(
        'Too many requests. Wait a minute and try again.',
      ),
    ).toBeVisible();
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }));

    expect(
      await screen.findByRole('region', { name: 'Membership' }),
    ).toBeVisible();
    expect(screen.getByText('3')).toBeVisible();
  });
});
