import type { ReactNode } from 'react';
import { categoryNames, PRODUCT_CATEGORIES } from '@/shared/catalog/product';
import { formatMoney } from '@/shared/lib/money';
import { Badge } from '@/shared/ui/Badge';
import type { MenuItem } from '../api/menu';

const FEW_LEFT = 5;

function StockState({ item }: { item: MenuItem }) {
  if (!item.in_stock) {
    return <Badge tone="neutral">Sold out</Badge>;
  }
  return item.stock_available <= FEW_LEFT ? (
    <Badge tone="warning">Only {item.stock_available} left</Badge>
  ) : (
    <Badge tone="success">In stock</Badge>
  );
}

interface MenuByCategoryProps {
  items: MenuItem[];
  renderAction?: (item: MenuItem) => ReactNode;
}

export function MenuByCategory({ items, renderAction }: MenuByCategoryProps) {
  const groups = PRODUCT_CATEGORIES.map((category) => ({
    category,
    items: items.filter((item) => item.product.category === category),
  })).filter((group) => group.items.length > 0);

  return (
    <div className="flex flex-col gap-4">
      {groups.map((group) => (
        <div key={group.category} className="flex flex-col gap-2">
          <h3 className="font-semibold">{categoryNames[group.category]}</h3>
          <ul className="divide-y divide-slate-200 rounded-lg border border-slate-200 bg-white">
            {group.items.map((item) => (
              <li
                key={item.product.id}
                className="flex flex-wrap items-center justify-between gap-3 p-3"
              >
                <div className="flex min-w-0 flex-col gap-1">
                  <span className="font-medium break-words">
                    {item.product.name}
                  </span>
                  {item.product.description && (
                    <span className="text-sm break-words text-slate-600">
                      {item.product.description}
                    </span>
                  )}
                  <span className="flex items-center gap-2 text-sm">
                    {formatMoney(item.unit_price_minor, item.currency)}
                    <StockState item={item} />
                  </span>
                </div>
                {renderAction?.(item)}
              </li>
            ))}
          </ul>
        </div>
      ))}
    </div>
  );
}
