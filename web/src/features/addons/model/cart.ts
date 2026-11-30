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

export function canAdd(cart: Cart, items: MenuItem[], item: MenuItem): boolean {
  const lines = cartLines(cart, items);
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

export function cartTotals(lines: CartLine[]): [string, number][] {
  const totals = new Map<string, number>();
  for (const { item, quantity } of lines) {
    const sum = totals.get(item.currency) ?? 0;
    totals.set(item.currency, sum + item.unit_price_minor * quantity);
  }
  return [...totals];
}
