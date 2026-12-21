import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw/http';
import { describe, expect, it } from 'vitest';
import { sessionStore } from '@/shared/session/sessionStore';
import { server } from '@/shared/testing/server';
import { TEST_USER_ID, testToken } from '@/shared/testing/token';
import { renderApp } from './testing/renderApp';

describe('the new event page', () => {
  it('asks before dropping a filled form, but not after creating it', async () => {
    sessionStore.signIn(testToken());
    let sent: unknown;
    server.use(
      http.get('*/config.json', () =>
        HttpResponse.json({ adminUserIds: TEST_USER_ID }),
      ),
      http.post('*/api/v1/events', async ({ request }) => {
        sent = await request.json();
        return HttpResponse.json(
          { event: { id: 'event-9', name: 'Gala' }, seat_count: 1 },
          { status: 201 },
        );
      }),
      http.get('*/api/v1/admin/events/event-9', () =>
        HttpResponse.json({ error: 'not found' }, { status: 404 }),
      ),
    );
    const { router } = renderApp('/admin/events/new');
    const user = userEvent.setup();
    const type = async (label: string, text: string) =>
      user.type(await screen.findByLabelText(label), text);
    const next = () => user.click(screen.getByRole('button', { name: 'Next' }));
    const goToOverview = () =>
      user.click(screen.getByRole('link', { name: 'Overview' }));

    await type('Name', 'Gala');
    await goToOverview();
    await user.click(await screen.findByRole('button', { name: 'Stay' }));
    expect(router.state.location.pathname).toBe('/admin/events/new');
    expect(screen.getByLabelText('Name')).toHaveValue('Gala');

    await type('Venue', 'Hall');
    await next();
    await type('Starts', '2099-01-01T19:00');
    await type('Ends', '2099-01-01T21:00');
    await next();
    await type('Section name', 'Floor');
    await type('Rows', '1');
    await type('Seats per row', '1');
    await type('Price (USD)', '1');
    await next();
    await user.click(screen.getByRole('button', { name: 'Save as draft' }));

    await waitFor(() =>
      expect(router.state.location.pathname).toBe('/admin/events/event-9'),
    );
    expect(sent).toMatchObject({ name: 'Gala', status: 'draft' });
  });

  it('leaves when the admin says so', async () => {
    sessionStore.signIn(testToken());
    server.use(
      http.get('*/config.json', () =>
        HttpResponse.json({ adminUserIds: TEST_USER_ID }),
      ),
    );
    const { router } = renderApp('/admin/events/new');
    const user = userEvent.setup();

    await user.type(await screen.findByLabelText('Name'), 'Gala');
    await user.click(screen.getByRole('link', { name: 'Overview' }));
    await user.click(await screen.findByRole('button', { name: 'Leave' }));

    await waitFor(() => expect(router.state.location.pathname).toBe('/admin'));
  });
});
