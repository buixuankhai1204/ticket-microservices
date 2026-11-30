import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw/http';
import { describe, expect, it } from 'vitest';
import { server } from '@/shared/testing/server';
import { emptyMenu } from './testing/emptyMenu';
import { renderApp } from './testing/renderApp';

const event = (id: string, name: string) => ({
  id,
  name,
  description: 'Doors at <b>18:00</b>',
  venue: 'Hall',
  starts_at: '2099-01-01T19:00:00Z',
  ends_at: '2099-01-01T21:00:00Z',
});

describe('event list', () => {
  it('keeps the page and the filter in the address', async () => {
    const asked: string[] = [];
    server.use(
      http.get('*/api/v1/events', ({ request }) => {
        const { search, searchParams } = new URL(request.url);
        asked.push(search);
        const offset = Number(searchParams.get('offset'));
        return HttpResponse.json({
          data: [event(`event-${offset}`, `Show at ${offset}`)],
          pagination: {
            limit: 20,
            offset,
            total: 45,
            has_more: offset < 40,
          },
        });
      }),
    );
    const { router } = renderApp('/?upcoming=true&offset=20');
    const user = userEvent.setup();

    expect(await screen.findByText('Show at 20')).toBeVisible();
    const filter = screen.getByRole('checkbox', { name: 'Upcoming only' });
    expect(filter).toBeChecked();
    expect(asked).toEqual(['?limit=20&offset=20&upcoming=true']);

    await user.click(screen.getByRole('button', { name: 'Next' }));
    expect(await screen.findByText('Show at 40')).toBeVisible();
    expect(screen.getByRole('main')).not.toHaveFocus();
    expect(router.state.location.search).toBe('?upcoming=true&offset=40');

    await user.click(filter);
    expect(await screen.findByText('Show at 0')).toBeVisible();
    expect(router.state.location.search).toBe('');
    expect(asked.at(-1)).toBe('?limit=20&offset=0');
  });
});

describe('event page', () => {
  it('opens from the list and says when an event does not exist', async () => {
    server.use(
      emptyMenu(),
      http.get('*/api/v1/events', () =>
        HttpResponse.json({
          data: [event('event-1', 'Opening night')],
          pagination: { limit: 20, offset: 0, total: 1, has_more: false },
        }),
      ),
      http.get('*/api/v1/events/event-1', () =>
        HttpResponse.json(event('event-1', 'Opening night')),
      ),
      http.get('*/api/v1/events/event-1/seats', () =>
        HttpResponse.json({
          data: [],
          pagination: { limit: 100, offset: 0, total: 0, has_more: false },
        }),
      ),
      http.get('*/api/v1/events/past', () =>
        HttpResponse.json({
          ...event('past', 'Last year'),
          ends_at: '2020-01-01T21:00:00Z',
        }),
      ),
      http.get('*/api/v1/events/gone', () =>
        HttpResponse.json({ error: 'not found' }, { status: 404 }),
      ),
    );
    const { router } = renderApp('/');

    await userEvent.click(
      await screen.findByRole('link', { name: /Opening night/ }),
    );
    expect(
      await screen.findByRole('heading', { name: 'Opening night' }),
    ).toBeVisible();
    expect(screen.getByRole('main')).toHaveFocus();
    expect(screen.getByText('Doors at <b>18:00</b>')).toBeVisible();
    expect(await screen.findByText('This event has no seats')).toBeVisible();

    await router.navigate('/events/past');
    expect(await screen.findByText(/This event has ended/)).toBeVisible();
    expect(
      screen.queryByRole('heading', { name: 'Seats' }),
    ).not.toBeInTheDocument();

    await router.navigate('/events/gone');
    expect(
      await screen.findByRole('heading', { name: 'Page not found' }),
    ).toBeVisible();
  });
});
