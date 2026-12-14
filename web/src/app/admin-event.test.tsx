import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw/http';
import { beforeEach, describe, expect, it } from 'vitest';
import { sessionStore } from '@/shared/session/sessionStore';
import { server } from '@/shared/testing/server';
import { TEST_USER_ID, testToken } from '@/shared/testing/token';
import { renderApp } from './testing/renderApp';

function detail(status: string, endsAt = '2099-07-01T21:00:00Z') {
  return HttpResponse.json({
    event: {
      id: 'event-1',
      name: 'Jazz night',
      description: '',
      venue: 'Main hall',
      starts_at: '2020-07-01T18:00:00Z',
      ends_at: endsAt,
      created_at: '2020-06-01T12:00:00Z',
      status,
      cancel_reason: null,
    },
    status,
    cancel_reason: null,
    status_changed_at: null,
  });
}

describe('admin event page', () => {
  beforeEach(() => {
    sessionStore.signIn(testToken());
    server.use(
      http.get('*/config.json', () =>
        HttpResponse.json({ adminUserIds: TEST_USER_ID }),
      ),
    );
  });

  it('asks before publishing, pausing and resuming, then shows the new status', async () => {
    let status = 'draft';
    const sent: string[] = [];
    const next: Record<string, string> = {
      publish: 'on_sale',
      pause: 'paused',
      resume: 'on_sale',
    };
    server.use(
      http.get('*/api/v1/admin/events/event-1', () => detail(status)),
      http.post('*/api/v1/admin/events/event-1/:action', ({ params }) => {
        const action = String(params.action);
        sent.push(action);
        status = next[action] ?? status;
        return HttpResponse.json({ status });
      }),
    );
    renderApp('/admin/events/event-1');
    const user = userEvent.setup();
    const press = async (name: string) =>
      user.click(await screen.findByRole('button', { name }));

    expect(
      await screen.findByRole('heading', { name: 'Jazz night' }),
    ).toBeVisible();
    expect(screen.getByText('Main hall')).toBeVisible();
    expect(screen.getByText('Draft')).toBeVisible();
    const breadcrumbs = within(
      screen.getByRole('navigation', { name: 'Breadcrumb' }),
    );
    expect(breadcrumbs.getByRole('link', { name: 'Events' })).toHaveAttribute(
      'href',
      '/admin/events',
    );
    expect(breadcrumbs.getByText('Jazz night')).toHaveAttribute(
      'aria-current',
      'page',
    );

    await press('Publish');
    await press('Not now');
    expect(sent).toEqual([]);

    await press('Publish');
    await press('Yes, publish it');
    expect(await screen.findByText('On sale')).toBeVisible();

    await press('Pause sales');
    expect(sent).toEqual(['publish']);
    await press('Yes, pause sales');
    expect(await screen.findByText('Paused')).toBeVisible();

    await press('Resume sales');
    await press('Yes, resume sales');
    expect(await screen.findByText('On sale')).toBeVisible();
    expect(sent).toEqual(['publish', 'pause', 'resume']);
  });

  it('shows why a change was refused and offers what the event now allows', async () => {
    let status = 'on_sale';
    server.use(
      http.get('*/api/v1/admin/events/event-1', () => detail(status)),
      http.post('*/api/v1/admin/events/event-1/pause', () => {
        status = 'cancelled';
        return HttpResponse.json(
          { error: 'event is not on sale' },
          { status: 409 },
        );
      }),
    );
    renderApp('/admin/events/event-1');
    const user = userEvent.setup();

    await user.click(
      await screen.findByRole('button', { name: 'Pause sales' }),
    );
    await user.click(screen.getByRole('button', { name: 'Yes, pause sales' }));

    expect(await screen.findByText('Event is not on sale.')).toBeVisible();
    await waitFor(() =>
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument(),
    );
    expect(screen.getByText('Cancelled')).toBeVisible();
    expect(
      screen.queryByRole('button', { name: 'Pause sales' }),
    ).not.toBeInTheDocument();
  });

  it.each([
    [403, /no access/],
    [404, 'Event not found'],
  ])('explains a %i answer', async (code, message) => {
    server.use(
      http.get('*/api/v1/admin/events/event-1', () =>
        HttpResponse.json({ error: 'refused' }, { status: code }),
      ),
    );
    renderApp('/admin/events/event-1');

    expect(await screen.findByText(message)).toBeVisible();
    expect(
      screen.queryByRole('button', { name: 'Publish' }),
    ).not.toBeInTheDocument();
  });

  it('offers no action once the event has ended', async () => {
    server.use(
      http.get('*/api/v1/admin/events/event-1', () =>
        detail('draft', '2020-07-01T21:00:00Z'),
      ),
    );
    renderApp('/admin/events/event-1');

    expect(await screen.findByText('This event has ended.')).toBeVisible();
    expect(
      screen.queryByRole('button', { name: 'Publish' }),
    ).not.toBeInTheDocument();
  });
});
