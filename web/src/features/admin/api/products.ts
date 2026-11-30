import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { request } from '@/shared/api/http';
import { pageOf } from '@/shared/api/page';
import {
  productSchema,
  type Product,
  type ProductCategory,
} from '@/shared/catalog/product';

export const productsKey = ['admin', 'products'] as const;

export interface ProductFilter {
  category?: ProductCategory;
  status?: Product['status'];
  offset: number;
}

export function useProductList(filter: ProductFilter) {
  return useQuery({
    queryKey: [...productsKey, 'list', filter],
    queryFn: ({ signal }) =>
      request('/products', {
        query: { limit: 20, ...filter },
        schema: pageOf(productSchema),
        cache: 'no-store',
        signal,
      }),
    placeholderData: keepPreviousData,
    staleTime: 0,
  });
}

const productPath = (productId: string) =>
  `/products/${encodeURIComponent(productId)}`;

export function useProduct(productId: string) {
  return useQuery({
    queryKey: [...productsKey, productId],
    queryFn: ({ signal }) =>
      request(productPath(productId), {
        schema: productSchema,
        cache: 'no-store',
        signal,
      }),
    staleTime: 0,
  });
}

export interface ProductChanges {
  name: string;
  description: string;
  category: ProductCategory;
  price_minor: number;
}

export function createProduct(
  product: ProductChanges & { sku: string; currency: string },
) {
  return request('/products', {
    method: 'POST',
    body: product,
    schema: productSchema,
  });
}

export function updateProduct(
  productId: string,
  changes: ProductChanges & { status: Product['status'] },
) {
  return request(productPath(productId), {
    method: 'PUT',
    body: changes,
    schema: productSchema,
  });
}
