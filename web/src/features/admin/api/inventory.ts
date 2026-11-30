import { useQuery } from '@tanstack/react-query';
import { z } from 'zod';
import { fetchAllPages } from '@/shared/api/fetchAllPages';
import { request } from '@/shared/api/http';
import { pageOf } from '@/shared/api/page';
import { productSchema } from '@/shared/catalog/product';
import { productsKey } from './products';

export function useSellableProducts() {
  return useQuery({
    queryKey: [...productsKey, 'sellable'],
    queryFn: ({ signal }) =>
      fetchAllPages(
        (offset) =>
          request('/products', {
            query: { limit: 100, offset, status: 'active' },
            schema: pageOf(productSchema),
            cache: 'no-store',
            signal,
          }),
        { keyOf: (product) => product.id },
      ),
  });
}

const inventorySchema = z.object({
  product_id: z.string(),
  price_minor: z.number().int().nullable(),
  stock_total: z.number().int(),
  stock_available: z.number().int(),
  status: z.enum(['active', 'inactive']),
});

export type Inventory = z.infer<typeof inventorySchema>;

interface Target {
  eventId: string;
  productId: string;
}

const inventoryPath = ({ eventId, productId }: Target) =>
  `/products/events/${encodeURIComponent(eventId)}/inventory/${encodeURIComponent(productId)}`;

export interface StockSetting {
  stock_total: number;
  price_minor: number | null;
  status: Inventory['status'];
}

export function setStock(target: Target, setting: StockSetting) {
  return request(inventoryPath(target), {
    method: 'PUT',
    body: setting,
    schema: inventorySchema,
  });
}

export function adjustStock(
  target: Target,
  adjustment: { delta: number; reason: string },
) {
  return request(`${inventoryPath(target)}/stock-adjustments`, {
    method: 'POST',
    body: adjustment,
    schema: inventorySchema,
  });
}
