import { z } from 'zod';
import { ApiError } from '@/shared/api/errors';
import { request } from '@/shared/api/http';

const orderItemSchema = z.object({
  product_id: z.string(),
  name: z.string(),
  quantity: z.number().int(),
  unit_price_minor: z.number().int(),
  line_total_minor: z.number().int(),
});

export const orderSchema = z.object({
  id: z.string(),
  booking_id: z.string(),
  ticketed_event_id: z.string(),
  status: z.enum(['placed', 'cancelled']),
  cancel_reason: z.string().nullish(),
  currency: z.string(),
  total_minor: z.number().int(),
  item_count: z.number().int(),
  items: z.array(orderItemSchema),
  created_at: z.string(),
});

export type Order = z.infer<typeof orderSchema>;

export const orderKeys = {
  lists: ['orders', 'list'] as const,
  detail: (orderId: string) => ['orders', 'detail', orderId] as const,
};

export interface NewOrder {
  bookingId: string;
  lines: { productId: string; quantity: number }[];
}

function placeOrder({ bookingId, lines }: NewOrder) {
  return request('/product-orders', {
    method: 'POST',
    body: {
      booking_id: bookingId,
      items: lines.map((line) => ({
        product_id: line.productId,
        quantity: line.quantity,
      })),
    },
    schema: orderSchema,
  });
}

const CONFIRMATION_WAITS_MS = [1_000, 2_000, 3_000, 5_000];

function isConfirmationStillOnItsWay(error: unknown): boolean {
  return (
    error instanceof ApiError &&
    error.status === 409 &&
    error.message === 'booking not confirmed'
  );
}

export async function placeOrderOnceConfirmed(order: NewOrder) {
  for (const wait of CONFIRMATION_WAITS_MS) {
    try {
      return await placeOrder(order);
    } catch (error) {
      if (!isConfirmationStillOnItsWay(error)) {
        throw error;
      }
      await new Promise((resolve) => setTimeout(resolve, wait));
    }
  }
  return placeOrder(order);
}
