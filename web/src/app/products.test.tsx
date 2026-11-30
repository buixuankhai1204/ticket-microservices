import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw/http';
import { describe, expect, it } from 'vitest';
import { testMenuItem } from '@/features/addons/testing/menu';
import { sessionStore } from '@/shared/session/sessionStore';
import { server } from '@/shared/testing/server';
import { TEST_USER_ID, testToken } from '@/shared/testing/token';
import { renderApp } from './testing/renderApp';

describe('product catalog', () => {
  it('creates a product, then takes it off sale', async () => {
    sessionStore.signIn(testToken());
    let products: object[] = [];
    const sent: object[] = [];
    const product = { ...testMenuItem('cola').product, name: 'Cola' };
    server.use(
      http.get('*/config.json', () =>
        HttpResponse.json({ adminUserIds: TEST_USER_ID }),
      ),
      http.get('*/api/v1/products', () =>
        HttpResponse.json({
          data: products,
          pagination: {
            limit: 20,
            offset: 0,
            total: products.length,
            has_more: false,
          },
        }),
      ),
      http.get('*/api/v1/products/cola', () => HttpResponse.json(product)),
      http.post('*/api/v1/products', async ({ request }) => {
        sent.push((await request.json()) as object);
        products = [product];
        return HttpResponse.json(product, { status: 201 });
      }),
      http.put('*/api/v1/products/cola', async ({ request }) => {
        sent.push((await request.json()) as object);
        products = [{ ...product, status: 'inactive' }];
        return HttpResponse.json({ ...product, status: 'inactive' });
      }),
    );
    const { router } = renderApp('/admin/products/new');
    const user = userEvent.setup();

    await user.type(await screen.findByLabelText('SKU'), 'COLA');
    await user.type(screen.getByLabelText('Name'), 'Cola');
    await user.selectOptions(screen.getByLabelText('Category'), 'drink');
    await user.type(screen.getByLabelText('Price'), '4');
    await user.click(screen.getByRole('button', { name: 'Create product' }));

    await user.click(await screen.findByRole('link', { name: 'Edit Cola' }));
    const save = await screen.findByRole('button', { name: 'Save changes' });
    await user.selectOptions(screen.getByLabelText('Status'), 'inactive');
    await user.click(save);

    expect(
      await screen.findByText('Inactive', { selector: 'span' }),
    ).toBeVisible();
    await waitFor(() =>
      expect(router.state.location.pathname).toBe('/admin/products'),
    );
    expect(sent).toEqual([
      {
        sku: 'COLA',
        name: 'Cola',
        description: '',
        category: 'drink',
        currency: 'USD',
        price_minor: 400,
      },
      {
        name: 'Cola',
        description: '',
        category: 'drink',
        price_minor: 400,
        status: 'inactive',
      },
    ]);
  });
});
