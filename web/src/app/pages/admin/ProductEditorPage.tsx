import { useQueryClient } from '@tanstack/react-query';
import { useNavigate, useParams } from 'react-router';
import { menusKey } from '@/features/addons/api/menu';
import { useProduct } from '@/features/admin/api/products';
import { AdminError } from '@/features/admin/components/AdminError';
import { ProductForm } from '@/features/admin/components/ProductForm';
import { hasStatus } from '@/shared/api/errors';
import type { Product } from '@/shared/catalog/product';
import { EmptyState } from '@/shared/ui/EmptyState';
import { PageHeading } from '@/shared/ui/PageHeading';
import { LoadingState } from '@/shared/ui/Skeleton';
import { useToast } from '@/shared/ui/toast';

function useSaved() {
  const client = useQueryClient();
  const navigate = useNavigate();
  const toast = useToast();

  return (product: Product) => {
    void client.invalidateQueries({ queryKey: menusKey });
    toast(`Saved ${product.name}.`);
    void navigate('/admin/products');
  };
}

export function NewProductPage() {
  const saved = useSaved();

  return (
    <div className="flex flex-col gap-4">
      <PageHeading title="New product" />
      <ProductForm onSaved={saved} />
    </div>
  );
}

function ExistingProduct({ productId }: { productId: string }) {
  const saved = useSaved();
  const { data, error, isPending, refetch } = useProduct(productId);

  if (isPending) {
    return <LoadingState label="Loading the product" />;
  }
  if (!data) {
    return hasStatus(error, 404) || hasStatus(error, 400) ? (
      <EmptyState title="Product not found" />
    ) : (
      <AdminError error={error} onRetry={() => refetch()} />
    );
  }
  return <ProductForm key={data.id} product={data} onSaved={saved} />;
}

export function EditProductPage() {
  const { productId = '' } = useParams();

  return (
    <div className="flex flex-col gap-4">
      <PageHeading title="Edit product" />
      <ExistingProduct productId={productId} />
    </div>
  );
}
