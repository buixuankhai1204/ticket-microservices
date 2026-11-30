import { z } from 'zod';
import { PRODUCT_CATEGORIES } from '@/shared/catalog/product';
import { parseAmount } from '@/shared/lib/amount';

const length = (value: string) => [...value].length;

export const productFormSchema = z
  .object({
    sku: z
      .string()
      .trim()
      .regex(
        /^[A-Z0-9][A-Z0-9_-]{1,39}$/,
        'Use 2 to 40 capital letters, digits, - or _.',
      ),
    name: z
      .string()
      .trim()
      .min(1, 'Enter a name.')
      .refine((value) => length(value) <= 120, 'Use at most 120 characters.'),
    description: z
      .string()
      .refine((value) => length(value) <= 1000, 'Use at most 1000 characters.'),
    category: z.enum(PRODUCT_CATEGORIES),
    currency: z
      .string()
      .trim()
      .regex(/^[A-Z]{3}$/, 'Use a three-letter code such as USD.'),
    price: z.string(),
    status: z.enum(['active', 'inactive']),
  })
  .transform(({ price, ...product }, context) => {
    const priceMinor = parseAmount(price, product.currency);
    if (priceMinor === null) {
      context.addIssue({
        code: 'custom',
        path: ['price'],
        message: `Enter a price in ${product.currency}.`,
      });
      return z.NEVER;
    }
    return { ...product, priceMinor };
  });

export type ProductFormValues = z.input<typeof productFormSchema>;
export type ProductDraft = z.output<typeof productFormSchema>;
