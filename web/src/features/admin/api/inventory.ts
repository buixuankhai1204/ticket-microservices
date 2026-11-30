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

const inventoryEntrySchema = inventorySchema.extend({
  unit_price_minor: z.number().int(),
  product: productSchema,
});

export type InventoryEntry = z.infer<typeof inventoryEntrySchema>;

export const eventInventoryKey = (eventId: string) =>
  ['admin', 'inventory', eventId] as const;

export function useEventInventory(eventId: string) {
  return useQuery({
    queryKey: eventInventoryKey(eventId),
    queryFn: ({ signal }) =>
      fetchAllPages(
        (offset) =>
          request(`/products/events/${encodeURIComponent(eventId)}/inventory`, {
            query: { limit: 100, offset },
            schema: pageOf(inventoryEntrySchema),
            cache: 'no-store',
            signal,
          }),
        { keyOf: (entry) => entry.product_id },
      ),
    staleTime: 0,
  });
}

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
