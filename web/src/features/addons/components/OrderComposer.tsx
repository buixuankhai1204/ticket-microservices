import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useRef, useState } from 'react';
import { Link } from 'react-router';
import { isOutcomeUnknown } from '@/shared/api/errors';
import { formatMoney } from '@/shared/lib/money';
import { useIsMounted } from '@/shared/lib/useIsMounted';
import { Button } from '@/shared/ui/Button';
import { EmptyState } from '@/shared/ui/EmptyState';
import { ErrorState } from '@/shared/ui/ErrorState';
import { Notice } from '@/shared/ui/Notice';
import { LoadingState } from '@/shared/ui/Skeleton';
import { StickyBar } from '@/shared/ui/StickyBar';
import { menuKey, useEventMenu, type MenuItem } from '../api/menu';
import { orderKeys, placeOrderOnceConfirmed, type Order } from '../api/orders';
import {
  canAdd,
  cartLines,
  cartTotal,
  changeQuantity,
  MAX_ORDER_LINES,
  shortfalls,
  type Cart,
} from '../model/cart';
import { describeOrderError, describeShortfall } from '../model/messages';
import { MenuByCategory } from './MenuByCategory';

interface OrderComposerProps {
  bookingId: string;
  eventId: string;
  onOrdered?: (order: Order) => void;
  onUnknownOutcome: () => void;
}

export function OrderComposer({
  bookingId,
  eventId,
  onOrdered,
  onUnknownOutcome,
}: OrderComposerProps) {
  const client = useQueryClient();
  const menu = useEventMenu(eventId);
  const [cart, setCart] = useState<Cart>({});
  const sent = useRef(false);
  const stillHere = useIsMounted();
  const stockChanged = () =>
    void client.invalidateQueries({ queryKey: menuKey(eventId) });

  const order = useMutation({
    mutationFn: placeOrderOnceConfirmed,
    onSuccess: (placed) => {
      client.setQueryData(orderKeys.detail(placed.id), placed);
      void client.invalidateQueries({ queryKey: orderKeys.lists });
      stockChanged();
      setCart({});
      onOrdered?.(placed);
    },
    onError: (error) => {
      if (isOutcomeUnknown(error)) {
        void client.invalidateQueries({ queryKey: orderKeys.lists });
        if (stillHere()) {
          onUnknownOutcome();
        }
      } else {
        stockChanged();
      }
    },
    onSettled: (_, error) => {
      if (!error || !isOutcomeUnknown(error)) {
        sent.current = false;
      }
    },
  });

  if (menu.isPending) {
    return <LoadingState label="Loading the menu" />;
  }
  const items = menu.data;
  if (!items) {
    return <ErrorState error={menu.error} onRetry={() => menu.refetch()} />;
  }
  if (items.length === 0) {
    return <EmptyState title="Nothing to order for this event" />;
  }

  const lines = cartLines(cart, items);
  const lowered = order.isPending ? [] : shortfalls(cart, items);
  const currency = lines[0]?.item.currency;
  const mixedMenu =
    currency !== undefined && items.some((item) => item.currency !== currency);

  const change = (item: MenuItem, by: 1 | -1) => {
    order.reset();
    setCart(changeQuantity(cart, items, item, by));
  };

  const submit = () => {
    if (!sent.current) {
      sent.current = true;
      order.mutate({
        bookingId,
        lines: lines.map(({ item, quantity }) => ({
          productId: item.product.id,
          quantity,
        })),
      });
    }
  };

  return (
    <div className="flex flex-col gap-3">
      <MenuByCategory
        items={items}
        renderAction={(item) => {
          const quantity =
            lines.find((line) => line.item.product.id === item.product.id)
              ?.quantity ?? 0;
          return (
            <div className="flex items-center gap-2">
              <Button
                variant="secondary"
                aria-label={`Remove one ${item.product.name}`}
                disabled={quantity === 0 || order.isPending}
                onClick={() => change(item, -1)}
              >
                −
              </Button>
              <output
                aria-label={`Quantity of ${item.product.name}`}
                className="w-6 text-center"
              >
                {quantity}
              </output>
              <Button
                variant="secondary"
                aria-label={`Add one ${item.product.name}`}
                disabled={!canAdd(cart, items, item) || order.isPending}
                onClick={() => change(item, 1)}
              >
                +
              </Button>
            </div>
          );
        }}
      />
      {lines.length >= MAX_ORDER_LINES && (
        <Notice tone="warning">
          An order can hold up to {MAX_ORDER_LINES} different items.
        </Notice>
      )}
      {lowered.length > 0 && (
        <Notice tone="warning">
          {lowered.map((each) => (
            <p key={each.productId}>{describeShortfall(each)}</p>
          ))}
        </Notice>
      )}
      {mixedMenu && (
        <Notice>
          An order uses one currency. Order items priced in another currency
          separately.
        </Notice>
      )}
      {order.error && !isOutcomeUnknown(order.error) && (
        <ErrorState
          error={order.error}
          message={describeOrderError(order.error)}
        />
      )}
      {order.data && lines.length === 0 && (
        <Notice tone="success">
          Order placed for{' '}
          {formatMoney(order.data.total_minor, order.data.currency)}.{' '}
          <Link to={`/orders/${order.data.id}`} className="underline">
            View order
          </Link>
        </Notice>
      )}
      <StickyBar pinned={lines.length > 0}>
        <p className="font-semibold">
          {currency === undefined
            ? 'Your order is empty.'
            : `Order total: ${formatMoney(cartTotal(lines), currency)}`}
        </p>
        <Button
          disabled={lines.length === 0 || order.isPending}
          onClick={submit}
        >
          {order.isPending ? 'Placing order…' : 'Place order'}
        </Button>
      </StickyBar>
    </div>
  );
}
