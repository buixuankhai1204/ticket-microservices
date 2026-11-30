import { Link, useSearchParams } from 'react-router';
import { ProductTable } from '@/features/admin/components/ProductTable';
import { categoryNames, PRODUCT_CATEGORIES } from '@/shared/catalog/product';
import { useOffsetParam } from '@/shared/lib/useOffsetParam';
import { buttonClass } from '@/shared/ui/Button';
import { PageHeading } from '@/shared/ui/PageHeading';
import { SelectField } from '@/shared/ui/SelectField';

const statuses = ['active', 'inactive'] as const;

export function ProductsPage() {
  const [params, setParams] = useSearchParams();
  const [offset, setOffset] = useOffsetParam();
  const category = PRODUCT_CATEGORIES.find(
    (each) => each === params.get('category'),
  );
  const status = statuses.find((each) => each === params.get('status'));

  const filterBy = (name: string, value: string) => {
    setParams((current) => {
      const next = new URLSearchParams(current);
      next.delete('offset');
      if (value) {
        next.set(name, value);
      } else {
        next.delete(name);
      }
      return next;
    });
  };

  return (
    <div className="flex flex-col gap-4">
      <PageHeading title="Products">
        <Link to="/admin/products/new" className={buttonClass()}>
          New product
        </Link>
      </PageHeading>
      <div className="flex flex-wrap gap-3">
        <SelectField
          label="Category"
          value={category ?? ''}
          onChange={(change) => filterBy('category', change.target.value)}
          options={[
            { value: '', label: 'All categories' },
            ...PRODUCT_CATEGORIES.map((each) => ({
              value: each,
              label: categoryNames[each],
            })),
          ]}
        />
        <SelectField
          label="Status"
          value={status ?? ''}
          onChange={(change) => filterBy('status', change.target.value)}
          options={[
            { value: '', label: 'Any status' },
            { value: 'active', label: 'Active' },
            { value: 'inactive', label: 'Inactive' },
          ]}
        />
      </div>
      <ProductTable
        filter={{ category, status, offset }}
        onOffsetChange={setOffset}
      />
    </div>
  );
}
