import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw/http';
import { describe, expect, it } from 'vitest';
import { testMenuItem } from '@/features/addons/testing/menu';
import { sessionStore } from '@/shared/session/sessionStore';
import { server } from '@/shared/testing/server';
import { TEST_USER_ID, testToken } from '@/shared/testing/token';
import { renderApp } from './testing/renderApp';

const page = (data: object[]) =>
  HttpResponse.json({
    data,
    pagination: { limit: 100, offset: 0, total: data.length, has_more: false },
  });

describe('event stock', () => {
  it('adds a product to an event and adjusts its stock', async () => {
    sessionStore.signIn(testToken());
    let available = 0;
    const sent: object[] = [];
    const record = (total: number) =>
      HttpResponse.json({
        product_id: 'cola',
        price_minor: 450,
        stock_total: total,
        stock_available: available,
        status: 'active',
      });
    server.use(
      http.get('*/config.json', () =>
        HttpResponse.json({ adminUserIds: TEST_USER_ID }),
      ),
      http.get('*/api/v1/events', () =>
        page([
          {
            id: 'event-1',
            name: 'Opening night',
            description: '',
            venue: 'Hall',
            starts_at: '2027-01-01T19:00:00Z',
            ends_at: '2027-01-01T21:00:00Z',
          },
        ]),
      ),
      http.get('*/api/v1/products', () => page([testMenuItem('cola').product])),
      http.get('*/api/v1/products/events/event-1/menu', () =>
        page(
          available > 0
            ? [testMenuItem('cola', { stock_available: available })]
            : [],
        ),
      ),
      http.put(
        '*/api/v1/products/events/event-1/inventory/cola',
        async ({ request }) => {
          sent.push((await request.json()) as object);
          available = 100;
          return record(100);
        },
      ),
      http.post(
        '*/api/v1/products/events/event-1/inventory/cola/stock-adjustments',
        async ({ request }) => {
          sent.push((await request.json()) as object);
          available = 95;
          return record(95);
        },
      ),
    );
    renderApp('/admin/inventory');
    const user = userEvent.setup();
    await screen.findByRole('option', { name: 'Opening night' });
    await user.selectOptions(screen.getByLabelText('Event'), 'event-1');

    const set = within(
      await screen.findByRole('form', { name: 'Set stock and price' }),
    );
    await user.selectOptions(set.getByLabelText('Product'), 'cola');
    await user.type(set.getByLabelText('Total stock'), '100');
    await user.type(set.getByLabelText('Event price'), '4.50');
    await user.click(set.getByRole('button', { name: 'Save stock' }));
    expect(await set.findByText('Saved: 100 of 100 available.')).toBeVisible();

    const adjust = within(screen.getByRole('form', { name: 'Adjust stock' }));
    await user.selectOptions(adjust.getByLabelText('Product'), 'cola');
    await user.type(adjust.getByLabelText('Change'), '-5');
    await user.type(adjust.getByLabelText('Reason'), 'broken bottles');
    await user.click(adjust.getByRole('button', { name: 'Apply change' }));

    expect(await adjust.findByText('Saved: 95 of 95 available.')).toBeVisible();
    expect(await screen.findByRole('cell', { name: '95' })).toBeVisible();
    expect(sent).toEqual([
      { stock_total: 100, price_minor: 450, status: 'active' },
      { delta: -5, reason: 'broken bottles' },
    ]);
  });
});
