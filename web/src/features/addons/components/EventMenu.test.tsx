import { screen } from '@testing-library/react';
import { http, HttpResponse } from 'msw/http';
import { describe, expect, it } from 'vitest';
import { renderWithClient } from '@/shared/testing/renderWithClient';
import { server } from '@/shared/testing/server';
import { testMenuItem } from '../testing/menu';
import { EventMenu } from './EventMenu';

describe('EventMenu', () => {
  it('shows the event price and stock state of each item', async () => {
    server.use(
      http.get('*/api/v1/products/events/event-1/menu', () =>
        HttpResponse.json({
          data: [
            testMenuItem('cola'),
            testMenuItem('beer', { stock_available: 3 }),
            testMenuItem('water', { stock_available: 0, in_stock: false }),
          ],
          pagination: { limit: 100, offset: 0, total: 3, has_more: false },
        }),
      ),
    );
    renderWithClient(<EventMenu eventId="event-1" />);

    const rows = await screen.findAllByRole('listitem');

    expect(rows.map((row) => row.textContent)).toEqual([
      expect.stringContaining('cola$4.50In stock'),
      expect.stringContaining('beer$4.50Only 3 left'),
      expect.stringContaining('water$4.50Sold out'),
    ]);
  });
});
