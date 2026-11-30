import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw/http';
import { describe, expect, it } from 'vitest';
import { sessionStore } from '@/shared/session/sessionStore';
import { server } from '@/shared/testing/server';
import { TEST_USER_ID, testToken } from '@/shared/testing/token';
import { renderApp } from './testing/renderApp';

describe('analytics', () => {
  it('shows figures, missing data and refused access for each view', async () => {
    sessionStore.signIn(testToken());
    const refused = () =>
      HttpResponse.json({ error: 'admin access required' }, { status: 403 });
    const missing = () =>
      HttpResponse.json({ error: 'not found' }, { status: 404 });
    server.use(
      http.get('*/config.json', () =>
        HttpResponse.json({ adminUserIds: TEST_USER_ID }),
      ),
      http.get('*/api/v1/events', () =>
        HttpResponse.json({
          data: ['sold', 'quiet', 'secret'].map((id) => ({
            id,
            name: id,
            description: '',
            venue: 'Hall',
            starts_at: '2099-01-01T19:00:00Z',
            ends_at: '2099-01-01T21:00:00Z',
          })),
          pagination: { limit: 100, offset: 0, total: 3, has_more: false },
        }),
      ),
      http.get('*/api/v1/analytics/events/sold', () =>
        HttpResponse.json({ event_id: 'sold', confirmed: 7, cancelled: 2 }),
      ),
      http.get('*/api/v1/analytics/events/quiet', missing),
      http.get('*/api/v1/analytics/events/secret', refused),
      http.get(
        '*/api/v1/analytics/users/11111111-1111-4111-8111-000000000001',
        () =>
          HttpResponse.json({
            user_id: '11111111-1111-4111-8111-000000000001',
            email: 'known@example.com',
            registered_at: '2026-11-01T10:00:00Z',
            recorded_at: '2026-11-01T10:00:01Z',
          }),
      ),
      http.get(
        '*/api/v1/analytics/users/11111111-1111-4111-8111-000000000002',
        missing,
      ),
      http.get(
        '*/api/v1/analytics/users/11111111-1111-4111-8111-000000000003',
        refused,
      ),
    );
    renderApp('/admin/analytics');
    const user = userEvent.setup();
    await screen.findByRole('option', { name: 'sold' });
    const bookings = within(
      screen.getByRole('region', { name: 'Event bookings' }),
    );
    const registration = within(
      screen.getByRole('region', { name: 'User registration' }),
    );
    const chooseEvent = (id: string) =>
      user.selectOptions(bookings.getByLabelText('Event'), id);
    const lookUp = async (id: string) => {
      await user.clear(registration.getByLabelText('User ID'));
      await user.type(registration.getByLabelText('User ID'), id);
      await user.click(registration.getByRole('button', { name: 'Look up' }));
    };

    await lookUp('not-an-id');
    expect(registration.getByText(/Enter a user ID such as/)).toBeVisible();
    expect(registration.queryByRole('alert')).not.toBeInTheDocument();

    await chooseEvent('sold');
    expect(await bookings.findByText('7')).toBeVisible();
    expect(bookings.getByText('2')).toBeVisible();
    await chooseEvent('quiet');
    expect(await bookings.findByText('No data yet')).toBeVisible();
    await chooseEvent('secret');
    expect(await bookings.findByText(/no access/)).toBeVisible();

    await lookUp('11111111-1111-4111-8111-000000000001');
    expect(await registration.findByText('known@example.com')).toBeVisible();
    await lookUp('11111111-1111-4111-8111-000000000002');
    expect(await registration.findByText('No data yet')).toBeVisible();
    await lookUp('11111111-1111-4111-8111-000000000003');
    expect(await registration.findByText(/no access/)).toBeVisible();
  });
});
