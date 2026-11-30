import { describe, expect, it } from 'vitest';
import { testMenuItem } from '../testing/menu';
import {
  canAdd,
  cartLines,
  changeQuantity,
  shortfalls,
  type Cart,
} from './cart';

const items = Array.from({ length: 21 }, (_, index) =>
  testMenuItem(`item-${index}`),
);

function add(cart: Cart, index: number, times: number): Cart {
  const item = items[index] ?? testMenuItem('unknown');
  return Array.from({ length: times }).reduce<Cart>(
    (next) => changeQuantity(next, items, item, 1),
    cart,
  );
}

describe('cart', () => {
  it('stops at 10 of an item and at 20 different items', () => {
    let cart = add({}, 0, 12);
    expect(cart['item-0']).toBe(10);

    for (let index = 1; index < 21; index += 1) {
      cart = add(cart, index, 1);
    }

    expect(Object.keys(cart)).toHaveLength(20);
    expect(cart['item-20']).toBeUndefined();
  });

  it('keeps an order to one currency', () => {
    const menu = [
      testMenuItem('cola'),
      testMenuItem('wine', { currency: 'EUR' }),
    ];
    const [cola, wine] = menu as [(typeof menu)[0], (typeof menu)[0]];

    const cart = changeQuantity({}, menu, cola, 1);

    expect(canAdd(cart, menu, wine)).toBe(false);
    expect(changeQuantity(cart, menu, wine, 1)).toEqual({ cola: 1 });
    expect(canAdd(changeQuantity(cart, menu, cola, -1), menu, wine)).toBe(true);
  });

  it('follows the stock when the menu changes', () => {
    const cart = add(add({}, 0, 8), 1, 2);
    const restocked = [
      testMenuItem('item-0', { stock_available: 3 }),
      testMenuItem('item-1', { stock_available: 0, in_stock: false }),
    ];

    expect(
      cartLines(cart, restocked).map((line) => [
        line.item.product.id,
        line.quantity,
      ]),
    ).toEqual([['item-0', 3]]);
    expect(shortfalls(cart, restocked)).toEqual([
      { productId: 'item-0', name: 'item-0', left: 3 },
      { productId: 'item-1', name: 'item-1', left: 0 },
    ]);
    expect(shortfalls(cart, [])).toHaveLength(2);
    expect(
      shortfalls(
        changeQuantity(
          cart,
          restocked,
          testMenuItem('item-0', { stock_available: 3 }),
          -1,
        ),
        restocked,
      ),
    ).toEqual([]);
  });
});
