import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation } from '@tanstack/react-query';
import { useRef } from 'react';
import { useForm } from 'react-hook-form';
import { isOutcomeUnknown } from '@/shared/api/errors';
import type { Product } from '@/shared/catalog/product';
import { Button } from '@/shared/ui/Button';
import { Notice } from '@/shared/ui/Notice';
import { SelectField } from '@/shared/ui/SelectField';
import { TextField } from '@/shared/ui/TextField';
import { adjustStock, setStock, type Inventory } from '../api/inventory';
import { adjustStockSchema, setStockSchema } from '../model/stockForms';
import { AdminError } from './AdminError';

interface StockFormProps {
  eventId: string;
  products: Product[];
  onChanged: () => void;
}

const productOptions = (products: Product[]) => [
  { value: '', label: 'Choose a product' },
  ...products.map((product) => ({
    value: product.id,
    label: `${product.name} (${product.sku})`,
  })),
];

function useStockChange<T>(
  change: (input: T) => Promise<Inventory>,
  onChanged: () => void,
) {
  const sending = useRef(false);
  const mutation = useMutation({
    mutationFn: change,
    onSuccess: onChanged,
    onError: (error) => {
      if (isOutcomeUnknown(error)) {
        onChanged();
      }
    },
    onSettled: () => {
      sending.current = false;
    },
  });
  const send = (input: T, onSaved?: () => void) => {
    if (!sending.current) {
      sending.current = true;
      mutation.mutate(input, { onSuccess: () => onSaved?.() });
    }
  };
  return { ...mutation, send };
}

function Outcome({
  error,
  saved,
}: {
  error: unknown;
  saved: Inventory | undefined;
}) {
  if (error) {
    return (
      <AdminError
        error={error}
        message={
          isOutcomeUnknown(error)
            ? 'We could not confirm whether the stock changed. Check the current stock before you repeat it.'
            : undefined
        }
      />
    );
  }
  return saved ? (
    <Notice tone="success">
      Saved: {saved.stock_available} of {saved.stock_total} available.
    </Notice>
  ) : null;
}

export function SetStockForm({ eventId, products, onChanged }: StockFormProps) {
  const currencyOf = (productId: string) =>
    products.find((product) => product.id === productId)?.currency ?? 'USD';
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm({
    resolver: zodResolver(setStockSchema(currencyOf)),
    defaultValues: {
      productId: '',
      total: '',
      price: '',
      status: 'active' as const,
    },
  });
  const change = useStockChange(
    ({
      productId,
      setting,
    }: {
      productId: string;
      setting: Parameters<typeof setStock>[1];
    }) => setStock({ eventId, productId }, setting),
    onChanged,
  );

  return (
    <form
      noValidate
      aria-label="Set stock and price"
      className="flex flex-col gap-3 rounded-lg border border-slate-200 bg-white p-4"
      onSubmit={(submitted) =>
        void handleSubmit((input) => change.send(input))(submitted)
      }
    >
      <h2 className="font-semibold">Set stock and price</h2>
      <p className="text-sm text-slate-600">
        Adds the product to the event, or replaces its total stock and price.
      </p>
      <SelectField
        label="Product"
        options={productOptions(products)}
        error={errors.productId?.message}
        {...register('productId')}
      />
      <TextField
        label="Total stock"
        inputMode="numeric"
        error={errors.total?.message}
        {...register('total')}
      />
      <TextField
        label="Event price"
        inputMode="decimal"
        hint="Leave empty to use the catalog price."
        error={errors.price?.message}
        {...register('price')}
      />
      <SelectField
        label="Status"
        options={[
          { value: 'active', label: 'On sale' },
          { value: 'inactive', label: 'Not on sale' },
        ]}
        {...register('status')}
      />
      <Outcome error={change.error} saved={change.data} />
      <Button type="submit" className="self-start" disabled={change.isPending}>
        Save stock
      </Button>
    </form>
  );
}

export function AdjustStockForm({
  eventId,
  products,
  onChanged,
}: StockFormProps) {
  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm({
    resolver: zodResolver(adjustStockSchema),
    defaultValues: { productId: '', delta: '', reason: '' },
  });
  const change = useStockChange(
    ({
      productId,
      adjustment,
    }: {
      productId: string;
      adjustment: Parameters<typeof adjustStock>[1];
    }) => adjustStock({ eventId, productId }, adjustment),
    onChanged,
  );

  return (
    <form
      noValidate
      aria-label="Adjust stock"
      className="flex flex-col gap-3 rounded-lg border border-slate-200 bg-white p-4"
      onSubmit={(submitted) =>
        void handleSubmit((input) => change.send(input, reset))(submitted)
      }
    >
      <h2 className="font-semibold">Adjust stock</h2>
      <p className="text-sm text-slate-600">
        Adds to or takes from the stock of a product already on this event.
      </p>
      <SelectField
        label="Product"
        options={productOptions(products)}
        error={errors.productId?.message}
        {...register('productId')}
      />
      <TextField
        label="Change"
        hint="For example 10 or -5."
        error={errors.delta?.message}
        {...register('delta')}
      />
      <TextField
        label="Reason"
        error={errors.reason?.message}
        {...register('reason')}
      />
      <Outcome error={change.error} saved={change.data} />
      <Button type="submit" className="self-start" disabled={change.isPending}>
        Apply change
      </Button>
    </form>
  );
}
