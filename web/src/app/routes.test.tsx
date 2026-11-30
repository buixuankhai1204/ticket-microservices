import { screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { renderApp } from './testing/renderApp';

describe('routes', () => {
  it.each([
    ['/bookings', 'My bookings'],
    ['/nowhere', 'Page not found'],
  ])('renders %s inside the shell', async (path, heading) => {
    renderApp(path);

    expect(await screen.findByRole('heading', { name: heading })).toBeVisible();
    expect(screen.getByRole('navigation', { name: 'Main' })).toBeVisible();
  });
});
