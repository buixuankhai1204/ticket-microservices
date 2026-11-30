import { z } from 'zod';
import { parseAmount } from '@/shared/lib/amount';

export const MAX_STOCK = 1_000_000;

const product = z.string().min(1, 'Choose a product.');

export function setStockSchema(currencyOf: (productId: string) => string) {
  return z
    .object({
      productId: product,
      total: z
        .string()
        .trim()
        .regex(/^\d+$/, 'Enter a whole number.')
        .transform(Number)
        .refine((total) => total <= MAX_STOCK, `At most ${MAX_STOCK}.`),
      price: z.string().trim(),
      status: z.enum(['active', 'inactive']),
    })
    .transform(({ productId, total, price, status }, context) => {
      const currency = currencyOf(productId);
      const priceMinor = price ? parseAmount(price, currency) : null;
      if (price && priceMinor === null) {
        context.addIssue({
          code: 'custom',
          path: ['price'],
          message: `Enter a price in ${currency}, or leave it empty.`,
        });
        return z.NEVER;
      }
      return {
        productId,
        setting: { stock_total: total, price_minor: priceMinor, status },
      };
    });
}

export const adjustStockSchema = z
  .object({
    productId: product,
    delta: z
      .string()
      .trim()
      .regex(/^[+-]?\d+$/, 'Enter a number such as 10 or -5.')
      .transform(Number)
      .refine(
        (delta) => delta !== 0 && Math.abs(delta) <= MAX_STOCK,
        `Use 1 to ${MAX_STOCK}, added or removed.`,
      ),
    reason: z
      .string()
      .trim()
      .min(1, 'Say why the stock changes.')
      .max(200, 'Use at most 200 characters.'),
  })
  .transform(({ productId, ...adjustment }) => ({ productId, adjustment }));
