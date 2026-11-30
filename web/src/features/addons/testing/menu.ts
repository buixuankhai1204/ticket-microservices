import type { MenuItem } from '../api/menu';

export function testMenuItem(
  id: string,
  overrides: Partial<MenuItem> = {},
): MenuItem {
  return {
    product: {
      id,
      sku: id.toUpperCase(),
      name: id,
      description: '',
      category: 'drink',
      price_minor: 400,
      currency: 'USD',
      status: 'active',
    },
    unit_price_minor: 450,
    currency: 'USD',
    stock_available: 100,
    in_stock: true,
    ...overrides,
  };
}
