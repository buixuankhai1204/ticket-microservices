import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useRef } from 'react';
import { useForm } from 'react-hook-form';
import { isOutcomeUnknown } from '@/shared/api/errors';
import {
  categoryNames,
  PRODUCT_CATEGORIES,
  type Product,
} from '@/shared/catalog/product';
import { toAmount } from '@/shared/lib/amount';
import { Button } from '@/shared/ui/Button';
import { SelectField } from '@/shared/ui/SelectField';
import { TextAreaField } from '@/shared/ui/TextAreaField';
import { TextField } from '@/shared/ui/TextField';
import { createProduct, productsKey, updateProduct } from '../api/products';
import {
  productFormSchema,
  type ProductDraft,
  type ProductFormValues,
} from '../model/productForm';
import { AdminError } from './AdminError';

function formValues(product?: Product): ProductFormValues {
  if (!product) {
    return {
      sku: '',
      name: '',
      description: '',
      category: 'food',
      currency: 'USD',
      price: '',
      status: 'active',
    };
  }
  return {
    sku: product.sku,
    name: product.name,
    description: product.description,
    category: product.category,
    currency: product.currency,
    price: toAmount(product.price_minor, product.currency),
    status: product.status,
  };
}

function save(draft: ProductDraft, existing?: Product) {
  const changes = {
    name: draft.name,
    description: draft.description,
    category: draft.category,
    price_minor: draft.priceMinor,
  };
  return existing
    ? updateProduct(existing.id, { ...changes, status: draft.status })
    : createProduct({ ...changes, sku: draft.sku, currency: draft.currency });
}

interface ProductFormProps {
  product?: Product;
  onSaved: (product: Product) => void;
}

export function ProductForm({ product, onSaved }: ProductFormProps) {
  const client = useQueryClient();
  const sending = useRef(false);
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm({
    resolver: zodResolver(productFormSchema),
    defaultValues: formValues(product),
  });
  const mutation = useMutation({
    mutationFn: (draft: ProductDraft) => save(draft, product),
    onSuccess: (saved) => {
      void client.invalidateQueries({ queryKey: productsKey });
      onSaved(saved);
    },
    onSettled: () => {
      sending.current = false;
    },
  });

  const send = (draft: ProductDraft) => {
    if (!sending.current) {
      sending.current = true;
      mutation.mutate(draft);
    }
  };
  const busy = mutation.isPending || mutation.isSuccess;

  return (
    <form
      noValidate
      className="flex max-w-lg flex-col gap-4"
      onSubmit={(submitted) => void handleSubmit(send)(submitted)}
    >
      <TextField
        label="SKU"
        readOnly={Boolean(product)}
        hint={product ? 'The SKU cannot be changed.' : undefined}
        error={errors.sku?.message}
        required
        {...register('sku')}
      />
      <TextField
        label="Name"
        error={errors.name?.message}
        required
        {...register('name')}
      />
      <TextAreaField
        label="Description"
        error={errors.description?.message}
        {...register('description')}
      />
      <SelectField
        label="Category"
        options={PRODUCT_CATEGORIES.map((category) => ({
          value: category,
          label: categoryNames[category],
        }))}
        {...register('category')}
      />
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <TextField
          label="Price"
          inputMode="decimal"
          error={errors.price?.message}
          required
          {...register('price')}
        />
        <TextField
          label="Currency"
          readOnly={Boolean(product)}
          error={errors.currency?.message}
          required
          {...register('currency')}
        />
      </div>
      {product && (
        <SelectField
          label="Status"
          hint="Inactive products are not sold anywhere."
          options={[
            { value: 'active', label: 'Active' },
            { value: 'inactive', label: 'Inactive' },
          ]}
          {...register('status')}
        />
      )}
      {mutation.error && (
        <AdminError
          error={mutation.error}
          message={
            isOutcomeUnknown(mutation.error)
              ? 'We could not confirm whether the product was saved. Check the product list before you try again.'
              : undefined
          }
        />
      )}
      <Button type="submit" className="self-start" disabled={busy}>
        {busy ? 'Saving…' : product ? 'Save changes' : 'Create product'}
      </Button>
    </form>
  );
}
