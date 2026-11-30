import { z } from 'zod';

export const PRODUCT_CATEGORIES = [
  'food',
  'drink',
  'snack',
  'merchandise',
] as const;

export type ProductCategory = (typeof PRODUCT_CATEGORIES)[number];

export const categoryNames: Record<ProductCategory, string> = {
  food: 'Food',
  drink: 'Drinks',
  snack: 'Snacks',
  merchandise: 'Merchandise',
};

export const productSchema = z.object({
  id: z.string(),
  sku: z.string(),
  name: z.string(),
  description: z.string(),
  category: z.enum(PRODUCT_CATEGORIES),
  price_minor: z.number().int(),
  currency: z.string(),
  status: z.enum(['active', 'inactive']),
});

export type Product = z.infer<typeof productSchema>;
