import type { MenuItem } from '../api/menu';

export const MAX_ORDER_LINES = 20;
export const MAX_PER_ITEM = 10;

export type Cart = Readonly<Record<string, number>>;

export interface CartLine {
  item: MenuItem;
  quantity: number;
}

export function maxQuantity(item: MenuItem): number {
  return item.in_stock ? Math.min(MAX_PER_ITEM, item.stock_available) : 0;
}

export function cartLines(cart: Cart, items: MenuItem[]): CartLine[] {
  return items.flatMap((item) => {
    const quantity = Math.min(cart[item.product.id] ?? 0, maxQuantity(item));
    return quantity > 0 ? [{ item, quantity }] : [];
  });
}

export interface Shortfall {
  productId: string;
  name: string | null;
  left: number;
}

export function shortfalls(cart: Cart, items: MenuItem[]): Shortfall[] {
  const byId = new Map(items.map((item) => [item.product.id, item]));
  return Object.entries(cart).flatMap(([productId, wanted]) => {
    const item = byId.get(productId);
    const left = item ? maxQuantity(item) : 0;
    const name = item?.product.name ?? null;
    return wanted > left ? [{ productId, name, left }] : [];
  });
}

export function canAdd(cart: Cart, items: MenuItem[], item: MenuItem): boolean {
  const lines = cartLines(cart, items);
  const currency = lines[0]?.item.currency;
  if (currency !== undefined && currency !== item.currency) {
    return false;
  }
  const line = lines.find((each) => each.item.product.id === item.product.id);
  if (!line) {
    return lines.length < MAX_ORDER_LINES && maxQuantity(item) > 0;
  }
  return line.quantity < maxQuantity(item);
}

export function changeQuantity(
  cart: Cart,
  items: MenuItem[],
  item: MenuItem,
  change: 1 | -1,
): Cart {
  if (change === 1 && !canAdd(cart, items, item)) {
    return cart;
  }
  const lines = cartLines(cart, items).map((line) => [
    line.item.product.id,
    line.quantity,
  ]);
  const next: Record<string, number> = Object.fromEntries(lines);
  const quantity = (next[item.product.id] ?? 0) + change;
  if (quantity > 0) {
    next[item.product.id] = quantity;
  } else {
    delete next[item.product.id];
  }
  return next;
}

export function cartTotal(lines: CartLine[]): number {
  return lines.reduce(
    (sum, { item, quantity }) => sum + item.unit_price_minor * quantity,
    0,
  );
}
