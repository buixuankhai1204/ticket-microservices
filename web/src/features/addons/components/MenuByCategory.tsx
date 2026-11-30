import { useState, type ReactNode } from 'react';
import {
  categoryNames,
  PRODUCT_CATEGORIES,
  type ProductCategory,
} from '@/shared/catalog/product';
import { formatMoney } from '@/shared/lib/money';
import { Badge } from '@/shared/ui/Badge';
import { ChipGroup } from '@/shared/ui/ChipGroup';
import { PosterArt } from '@/shared/ui/PosterArt';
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
  const [chosen, setChosen] = useState<ProductCategory | 'all'>('all');
  const groups = PRODUCT_CATEGORIES.map((category) => ({
    category,
    items: items.filter((item) => item.product.category === category),
  })).filter((group) => group.items.length > 0);
  const shown = groups.some((group) => group.category === chosen)
    ? chosen
    : 'all';

  return (
    <div className="flex flex-col gap-4">
      {groups.length > 1 && (
        <ChipGroup
          label="Category"
          value={shown}
          onChange={setChosen}
          options={[
            { value: 'all', label: 'Everything' },
            ...groups.map(({ category }) => ({
              value: category,
              label: categoryNames[category],
            })),
          ]}
        />
      )}
      {groups
        .filter((group) => shown === 'all' || group.category === shown)
        .map((group) => (
          <div key={group.category} className="flex flex-col gap-2">
            <h3 className="font-semibold">{categoryNames[group.category]}</h3>
            <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {group.items.map((item) => (
                <li
                  key={item.product.id}
                  className="flex min-w-0 flex-col overflow-hidden rounded-xl border border-slate-200 bg-white"
                >
                  <PosterArt seed={item.product.id} className="h-16" />
                  <div className="flex flex-1 flex-col items-start gap-1 p-3">
                    <span className="font-medium break-words">
                      {item.product.name}
                    </span>
                    {item.product.description && (
                      <span className="text-sm break-words text-slate-600">
                        {item.product.description}
                      </span>
                    )}
                    <span className="flex flex-wrap items-center gap-2 text-sm">
                      {formatMoney(item.unit_price_minor, item.currency)}
                      <StockState item={item} />
                    </span>
                  </div>
                  {renderAction && (
                    <div className="flex justify-end border-t border-slate-100 p-3">
                      {renderAction(item)}
                    </div>
                  )}
                </li>
              ))}
            </ul>
          </div>
        ))}
    </div>
  );
}
