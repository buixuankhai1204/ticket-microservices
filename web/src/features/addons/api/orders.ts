import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { z } from 'zod';
import { ApiError } from '@/shared/api/errors';
import { request } from '@/shared/api/http';
import { pageOf } from '@/shared/api/page';

const orderItemSchema = z.object({
  product_id: z.string(),
  name: z.string(),
  quantity: z.number().int(),
  unit_price_minor: z.number().int(),
  line_total_minor: z.number().int(),
});

const orderSchema = z.object({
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
  booking: (bookingId: string) =>
    ['orders', 'list', 'booking', bookingId] as const,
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

const SHOP_CATCH_UP_WAITS_MS = [1_000, 2_000, 3_000, 5_000];

function isShopStillCatchingUp(
  error: unknown,
  bookingConfirmed: boolean,
): boolean {
  return (
    error instanceof ApiError &&
    error.status === 409 &&
    (error.message === 'booking not confirmed' ||
      (bookingConfirmed && error.message === 'booking hold expired'))
  );
}

export async function placeOrderOnceConfirmed(
  order: NewOrder,
  isBookingConfirmed: () => boolean,
) {
  for (const wait of SHOP_CATCH_UP_WAITS_MS) {
    try {
      return await placeOrder(order);
    } catch (error) {
      if (!isShopStillCatchingUp(error, isBookingConfirmed())) {
        throw error;
      }
      await new Promise((resolve) => setTimeout(resolve, wait));
    }
  }
  return placeOrder(order);
}

const RELEASE_POLL_MS = 3_000;
const RELEASE_FOLLOW_MS = 60_000;

const hasPlacedOrder = (orders: Order[] | undefined) =>
  orders?.some((order) => order.status === 'placed') ?? false;

export function useBookingOrders(bookingId: string, bookingCancelled: boolean) {
  const [gaveUp, setGaveUp] = useState(false);
  const query = useQuery({
    queryKey: orderKeys.booking(bookingId),
    queryFn: ({ signal }) =>
      request('/product-orders', {
        query: { booking_id: bookingId },
        schema: pageOf(orderSchema),
        signal,
      }),
    staleTime: 0,
    refetchInterval: ({ state }) =>
      bookingCancelled && !gaveUp && hasPlacedOrder(state.data?.data)
        ? RELEASE_POLL_MS
        : false,
  });
  const awaitingRelease = bookingCancelled && hasPlacedOrder(query.data?.data);

  useEffect(() => {
    if (!awaitingRelease) {
      return;
    }
    const timer = setTimeout(() => setGaveUp(true), RELEASE_FOLLOW_MS);
    return () => clearTimeout(timer);
  }, [awaitingRelease]);

  return query;
}

export function useOrderList(offset: number) {
  return useQuery({
    queryKey: [...orderKeys.lists, offset],
    queryFn: ({ signal }) =>
      request('/product-orders', {
        query: { limit: 20, offset },
        schema: pageOf(orderSchema),
        signal,
      }),
    placeholderData: keepPreviousData,
    staleTime: 0,
  });
}

const orderPath = (orderId: string) =>
  `/product-orders/${encodeURIComponent(orderId)}`;

export function useOrder(orderId: string) {
  return useQuery({
    queryKey: orderKeys.detail(orderId),
    queryFn: ({ signal }) =>
      request(orderPath(orderId), { schema: orderSchema, signal }),
    staleTime: 0,
  });
}

export function cancelOrder(orderId: string) {
  return request(orderPath(orderId), {
    method: 'DELETE',
    schema: orderSchema,
  });
}
