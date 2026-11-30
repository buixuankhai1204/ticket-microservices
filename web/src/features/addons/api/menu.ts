import { useQuery } from '@tanstack/react-query';
import { z } from 'zod';
import { fetchAllPages } from '@/shared/api/fetchAllPages';
import { request } from '@/shared/api/http';
import { pageOf } from '@/shared/api/page';
import { productSchema } from '@/shared/catalog/product';

const menuItemSchema = z.object({
  product: productSchema,
  unit_price_minor: z.number().int(),
  currency: z.string(),
  stock_available: z.number().int(),
  in_stock: z.boolean(),
});

export type MenuItem = z.infer<typeof menuItemSchema>;

export const menusKey = ['menu'] as const;

export const menuKey = (eventId: string) => [...menusKey, eventId] as const;

export function useEventMenu(eventId: string) {
  return useQuery({
    queryKey: menuKey(eventId),
    queryFn: ({ signal }) =>
      fetchAllPages(
        (offset) =>
          request(`/products/events/${encodeURIComponent(eventId)}/menu`, {
            query: { limit: 100, offset },
            schema: pageOf(menuItemSchema),
            cache: 'no-cache',
            signal,
          }),
        { keyOf: (item) => item.product.id },
      ),
  });
}
