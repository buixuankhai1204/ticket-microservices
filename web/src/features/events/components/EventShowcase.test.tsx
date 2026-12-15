import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw/http';
import { MemoryRouter, createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderWithClient } from '@/shared/testing/renderWithClient';
import { server } from '@/shared/testing/server';
import type { TicketEvent } from '../api/events';
import { EventShowcase } from './EventShowcase';
import { HERO_INTERVAL_MS, HeroCarousel } from './HeroCarousel';

function event(name: string, daysAhead: number): TicketEvent {
  const start = new Date(Date.now() + daysAhead * 86_400_000);
  return {
    id: name.toLowerCase().replaceAll(' ', '-'),
    name,
    description: '',
    venue: 'Hall',
    starts_at: start.toISOString(),
    ends_at: new Date(start.getTime() + 3_600_000).toISOString(),
    status: 'on_sale',
  };
}

function serve(events: TicketEvent[]) {
  server.use(
    http.get('*/api/v1/events', () =>
      HttpResponse.json({
        data: events,
        pagination: {
          limit: 100,
          offset: 0,
          total: events.length,
          has_more: false,
        },
      }),
    ),
  );
}

function renderShowcase() {
  const router = createMemoryRouter(
    [
      { path: '/', element: <EventShowcase /> },
      { path: '/events/:eventId/book', element: <p>Seats step</p> },
    ],
    { initialEntries: ['/'] },
  );
  renderWithClient(<RouterProvider router={router} />);
  return router;
}

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('home showcase', () => {
  it('shows five slides of seven, and the quick bar opens the seats step', async () => {
    serve([9, 3, 1, 6, 2, 5, 4].map((day) => event(`Show ${day}`, day + 0.5)));
    const router = renderShowcase();
    const user = userEvent.setup();

    const carousel = await screen.findByRole('region', {
      name: 'Featured events',
    });
    expect(
      within(carousel).getAllByRole('button', { name: /^Show / }),
    ).toHaveLength(5);
    expect(
      within(carousel).getByRole('link', { name: 'Book now: Show 1' }),
    ).toHaveAttribute('href', '/events/show-1');

    const bar = screen.getByRole('form', { name: 'Quick booking' });
    await user.click(within(bar).getByRole('button', { name: 'Book' }));
    expect(within(bar).getByText('Choose an event to book')).toBeVisible();

    await user.selectOptions(
      within(bar).getByRole('combobox', { name: 'Event' }),
      'show-6',
    );
    await user.click(within(bar).getByRole('button', { name: 'Book' }));
    expect(router.state.location.pathname).toBe('/events/show-6/book');
    expect(await screen.findByText('Seats step')).toBeVisible();
  });

  it('names an empty tab and links to the next one with events', async () => {
    serve([event('Far away', 40)]);
    const router = renderShowcase();
    const user = userEvent.setup();

    expect(
      await screen.findByRole('tab', { name: 'Coming soon' }),
    ).toHaveAttribute('aria-selected', 'true');
    await user.click(screen.getByRole('tab', { name: 'Now showing' }));
    expect(screen.getByText('Nothing in Now showing right now')).toBeVisible();

    await user.click(screen.getByRole('link', { name: 'See Coming soon' }));
    expect(router.state.location.search).toBe('?tab=soon');
    expect(screen.getByRole('tab', { name: 'Coming soon' })).toHaveAttribute(
      'aria-selected',
      'true',
    );
  });
});

describe('hero carousel', () => {
  const events = [event('One', 1), event('Two', 2), event('Three', 3)];

  function stubMotion(reduce: boolean) {
    vi.stubGlobal('matchMedia', () => ({
      matches: reduce,
      addEventListener: () => {},
      removeEventListener: () => {},
    }));
  }

  function renderCarousel() {
    vi.useFakeTimers();
    render(
      <MemoryRouter>
        <HeroCarousel events={events} />
      </MemoryRouter>,
    );
  }

  it('advances on its own and stays put when the visitor prefers reduced motion', () => {
    stubMotion(false);
    renderCarousel();
    expect(screen.getByRole('heading', { name: 'One' })).toBeVisible();
    act(() => vi.advanceTimersByTime(HERO_INTERVAL_MS));
    expect(screen.getByRole('heading', { name: 'Two' })).toBeVisible();
  });

  it('does not autoplay under reduced motion and hides the pause control', () => {
    stubMotion(true);
    renderCarousel();
    act(() => vi.advanceTimersByTime(HERO_INTERVAL_MS * 3));
    expect(screen.getByRole('heading', { name: 'One' })).toBeVisible();
    expect(
      screen.queryByRole('button', { name: 'Pause' }),
    ).not.toBeInTheDocument();
  });
});
