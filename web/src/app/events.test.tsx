import { screen, waitFor, within } from '@testing-library/react';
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
        if (searchParams.get('limit') === '20') {
          asked.push(search);
        }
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
    const all = within(screen.getByRole('region', { name: 'All events' }));
    expect(await all.findByText('Show at 0')).toBeVisible();
    expect(router.state.location.search).toBe('');
    expect(asked.at(-1)).toBe('?limit=20&offset=0');
  });
});

describe('event search', () => {
  it('suggests events from the keyboard and opens the chosen one', async () => {
    let requests = 0;
    server.use(
      emptyMenu(),
      http.get('*/api/v1/events', () => {
        requests += 1;
        return HttpResponse.json({
          data: [
            event('jazz', 'Jazz night'),
            {
              ...event('old', 'Jazz classics'),
              ends_at: '2020-01-01T21:00:00Z',
            },
          ],
          pagination: { limit: 100, offset: 0, total: 2, has_more: false },
        });
      }),
      http.get('*/api/v1/events/jazz', () =>
        HttpResponse.json(event('jazz', 'Jazz night')),
      ),
    );
    const { router } = renderApp('/login');
    const user = userEvent.setup();
    await screen.findByRole('heading', { name: 'Sign in' });
    const box = screen.getByRole('combobox', { name: 'Search events' });

    await user.type(box, 'j');
    expect(box).toHaveAttribute('aria-expanded', 'false');
    expect(requests).toBe(0);

    await user.type(box, 'azz');
    expect(
      await screen.findByRole('option', { name: /Jazz night/ }),
    ).toBeVisible();
    expect(screen.getAllByRole('option')).toHaveLength(2);

    await user.keyboard('{Escape}');
    expect(box).toHaveAttribute('aria-expanded', 'false');
    expect(box).toHaveValue('jazz');

    await user.keyboard('{ArrowDown}{ArrowDown}{Enter}');
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Jazz night' }),
    ).toBeVisible();
    expect(router.state.location.pathname).toBe('/events/jazz');
    expect(box).toHaveValue('');
  });

  it('searches every page from the header and can be cleared', async () => {
    const names = ['Jazz night', 'Rock night'];
    server.use(
      http.get('*/api/v1/events', ({ request }) => {
        const offset = Number(new URL(request.url).searchParams.get('offset'));
        return HttpResponse.json({
          data: [event(`event-${offset}`, names[offset / 100] ?? 'Other')],
          pagination: {
            limit: 100,
            offset,
            total: 101,
            has_more: offset === 0,
          },
        });
      }),
    );
    const { router } = renderApp('/login');
    const user = userEvent.setup();
    await screen.findByRole('heading', { name: 'Sign in' });

    const box = await screen.findByRole('combobox', { name: 'Search events' });
    await user.type(box, 'rock{Enter}');

    expect(await screen.findByText('1 event found')).toBeVisible();
    expect(screen.getByText('Rock night')).toBeVisible();
    expect(screen.queryByText('Jazz night')).not.toBeInTheDocument();
    expect(router.state.location.search).toBe('?q=rock');

    await user.click(screen.getByRole('radio', { name: 'Today' }));
    expect(await screen.findByText('0 events found')).toBeVisible();
    expect(router.state.location.search).toBe('?q=rock&when=today');

    await user.click(screen.getByRole('link', { name: 'Clear filters' }));
    expect(
      await screen.findByRole('heading', { name: 'Events' }),
    ).toBeVisible();
    expect(box).toHaveValue('');

    await user.click(screen.getByRole('radio', { name: 'Today' }));
    expect(
      await screen.findByRole('heading', { name: 'Events today' }),
    ).toBeVisible();
    expect(screen.getByRole('radio', { name: 'Today' })).toHaveFocus();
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
      http.get('*/api/v1/events/gone', () =>
        HttpResponse.json({ error: 'not found' }, { status: 404 }),
      ),
    );
    const { router } = renderApp('/');

    const all = within(
      await screen.findByRole('region', { name: 'All events' }),
    );
    await userEvent.click(
      await all.findByRole('link', { name: /Opening night/ }),
    );
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Opening night' }),
    ).toBeVisible();
    expect(screen.getByRole('main')).toHaveFocus();
    expect(screen.getByText('Doors at <b>18:00</b>')).toBeVisible();
    expect(await screen.findByText('This event has no seats')).toBeVisible();

    await router.navigate('/events/gone');
    expect(
      await screen.findByRole('heading', { name: 'Page not found' }),
    ).toBeVisible();
  });

  it.each([
    ['paused', 'Sales paused', /sales are paused/],
    ['cancelled', 'Cancelled', /has been cancelled/],
  ])('shows a %s event with its notice and no way to book', async (...row) => {
    const [status, badge, notice] = row;
    server.use(
      http.get('*/api/v1/events/event-1', () =>
        HttpResponse.json({
          ...event('event-1', 'Opening night'),
          status,
          cancel_reason: status === 'cancelled' ? 'The band is ill' : null,
        }),
      ),
    );
    renderApp('/events/event-1');

    expect(await screen.findByText(badge)).toBeVisible();
    expect(screen.getByText(notice)).toBeVisible();
    expect(screen.queryByText(/The band is ill/) !== null).toBe(
      status === 'cancelled',
    );
    expect(
      screen.queryByRole('link', { name: 'Book tickets' }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole('heading', { name: 'Seats' }),
    ).not.toBeInTheDocument();
  });

  it('shows an ended event with its notice and no way to book', async () => {
    server.use(
      http.get('*/api/v1/events/past', () =>
        HttpResponse.json({
          ...event('past', 'Last year'),
          ends_at: '2020-01-01T21:00:00Z',
        }),
      ),
    );
    renderApp('/events/past');

    expect(await screen.findByText(/This event has ended/)).toBeVisible();
    expect(
      screen.queryByRole('link', { name: 'Book tickets' }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole('heading', { name: 'Seats' }),
    ).not.toBeInTheDocument();
  });

  it('falls back to About and cleans the address when the tab is not offered', async () => {
    server.use(
      http.get('*/api/v1/events/event-1', () =>
        HttpResponse.json({
          ...event('event-1', 'Opening night'),
          status: 'paused',
        }),
      ),
    );
    const { router } = renderApp('/events/event-1?tab=food');

    expect(await screen.findByRole('tab', { name: 'About' })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    expect(
      screen.queryByRole('tab', { name: 'Food and drinks' }),
    ).not.toBeInTheDocument();
    await waitFor(() => expect(router.state.location.search).toBe(''));
  });

  it('shows the notice, not the seats, on the booking route of a cancelled event', async () => {
    server.use(
      http.get('*/api/v1/events/event-1', () =>
        HttpResponse.json({
          ...event('event-1', 'Opening night'),
          status: 'cancelled',
          cancel_reason: 'The band is ill',
        }),
      ),
    );
    renderApp('/events/event-1/book');

    expect(await screen.findByText(/has been cancelled/)).toBeVisible();
    expect(screen.getByText(/The band is ill/)).toBeVisible();
    expect(
      screen.queryByRole('heading', { name: 'Seats' }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: /^Book/ }),
    ).not.toBeInTheDocument();
  });

  it('offers Book tickets, keeps the tab in the address and opens the booking route', async () => {
    server.use(
      emptyMenu(),
      http.get('*/api/v1/events/event-1', () =>
        HttpResponse.json(event('event-1', 'Opening night')),
      ),
      http.get('*/api/v1/events/event-1/seats', () =>
        HttpResponse.json({
          data: [],
          pagination: { limit: 100, offset: 0, total: 0, has_more: false },
        }),
      ),
    );
    const { router } = renderApp('/events/event-1?tab=food');
    const user = userEvent.setup();

    expect(
      await screen.findByRole('tab', { name: 'Food and drinks' }),
    ).toHaveAttribute('aria-selected', 'true');
    await user.click(screen.getByRole('tab', { name: 'About' }));
    expect(router.state.location.search).toBe('?tab=about');
    expect(screen.getByText('Doors at <b>18:00</b>')).toBeVisible();

    await user.click(screen.getAllByRole('link', { name: 'Book tickets' })[0]!);
    expect(
      await screen.findByRole('heading', {
        level: 1,
        name: 'Book tickets for Opening night',
      }),
    ).toBeVisible();
    expect(router.state.location.pathname).toBe('/events/event-1/book');
    expect(await screen.findByText('This event has no seats')).toBeVisible();
  });
});
