import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw/http';
import { describe, expect, it } from 'vitest';
import { server } from '@/shared/testing/server';
import { renderApp } from './testing/renderApp';

describe('event list', () => {
  it('keeps the page and the filter in the address', async () => {
    const asked: string[] = [];
    server.use(
      http.get('*/api/v1/events', ({ request }) => {
        const { search, searchParams } = new URL(request.url);
        asked.push(search);
        const offset = Number(searchParams.get('offset'));
        return HttpResponse.json({
          data: [
            {
              id: `event-${offset}`,
              name: `Show at ${offset}`,
              description: '',
              venue: 'Hall',
              starts_at: '2027-01-01T19:00:00Z',
              ends_at: '2027-01-01T21:00:00Z',
            },
          ],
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
    expect(router.state.location.search).toBe('?upcoming=true&offset=40');

    await user.click(filter);
    expect(await screen.findByText('Show at 0')).toBeVisible();
    expect(router.state.location.search).toBe('');
    expect(asked.at(-1)).toBe('?limit=20&offset=0');
  });
});
