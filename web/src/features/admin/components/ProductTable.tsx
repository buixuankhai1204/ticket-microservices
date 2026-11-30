import { Link } from 'react-router';
import { hasStatus } from '@/shared/api/errors';
import { categoryNames } from '@/shared/catalog/product';
import { formatMoney } from '@/shared/lib/money';
import { Badge } from '@/shared/ui/Badge';
import { EmptyState } from '@/shared/ui/EmptyState';
import { Pagination } from '@/shared/ui/Pagination';
import { RefreshError } from '@/shared/ui/RefreshError';
import { LoadingState } from '@/shared/ui/Skeleton';
import { Table } from '@/shared/ui/Table';
import { useProductList, type ProductFilter } from '../api/products';
import { AdminError } from './AdminError';

interface ProductTableProps {
  filter: ProductFilter;
  onOffsetChange: (offset: number) => void;
}

export function ProductTable({ filter, onOffsetChange }: ProductTableProps) {
  const { data, error, isPending, refetch } = useProductList(filter);

  if (isPending) {
    return <LoadingState label="Loading products" />;
  }
  if (!data || hasStatus(error, 403)) {
    return <AdminError error={error} onRetry={() => refetch()} />;
  }

  return (
    <div className="flex flex-col gap-4">
      {error && (
        <RefreshError
          what="The product list"
          error={error}
          onRetry={() => refetch()}
        />
      )}
      {data.data.length === 0 ? (
        <EmptyState title="No products match" />
      ) : (
        <Table
          label="Products"
          columns={['SKU', 'Name', 'Category', 'Price', 'Status', 'Edit']}
        >
          {data.data.map((product) => (
            <tr key={product.id}>
              <td className="whitespace-nowrap">{product.sku}</td>
              <td className="min-w-32 break-words">{product.name}</td>
              <td>{categoryNames[product.category]}</td>
              <td>{formatMoney(product.price_minor, product.currency)}</td>
              <td>
                {product.status === 'active' ? (
                  <Badge tone="success">Active</Badge>
                ) : (
                  <Badge tone="neutral">Inactive</Badge>
                )}
              </td>
              <td>
                <Link
                  to={`/admin/products/${product.id}`}
                  aria-label={`Edit ${product.name}`}
                  className="font-medium underline"
                >
                  Edit
                </Link>
              </td>
            </tr>
          ))}
        </Table>
      )}
      <Pagination page={data.pagination} onChange={onOffsetChange} />
    </div>
  );
}
