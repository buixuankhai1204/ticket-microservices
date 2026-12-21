import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation } from '@tanstack/react-query';
import { useRef, type ChangeEvent } from 'react';
import { useForm } from 'react-hook-form';
import { isOutcomeUnknown } from '@/shared/api/errors';
import type { Product } from '@/shared/catalog/product';
import { toAmount } from '@/shared/lib/amount';
import { Button } from '@/shared/ui/Button';
import { Notice } from '@/shared/ui/Notice';
import { SelectField } from '@/shared/ui/SelectField';
import { TextField } from '@/shared/ui/TextField';
import {
  adjustStock,
  setStock,
  type Inventory,
  type InventoryEntry,
} from '../api/inventory';
import { adjustStockSchema, setStockSchema } from '../model/stockForms';
import { AdminError } from './AdminError';

interface StockFormProps {
  eventId: string;
  entries: InventoryEntry[];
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
  const forget = () => {
    if (!mutation.isPending) {
      mutation.reset();
    }
  };
  return { ...mutation, send, forget };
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

function currentValues(entry: InventoryEntry | undefined) {
  if (!entry) {
    return { total: '', price: '', status: 'active' as const };
  }
  return {
    total: String(entry.stock_total),
    price:
      entry.price_minor === null
        ? ''
        : toAmount(entry.price_minor, entry.product.currency),
    status: entry.status,
  };
}

export function SetStockForm({
  eventId,
  entries,
  sellable,
  onChanged,
}: StockFormProps & { sellable: Product[] }) {
  const byId = new Map(
    [...sellable, ...entries.map((entry) => entry.product)].map((product) => [
      product.id,
      product,
    ]),
  );
  const currencyOf = (productId: string) =>
    byId.get(productId)?.currency ?? 'USD';
  const {
    register,
    handleSubmit,
    setValue,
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
      onChange={change.forget}
      className="flex flex-col gap-3 rounded-card border border-line bg-surface p-4"
      onSubmit={(submitted) =>
        void handleSubmit((input) => change.send(input))(submitted)
      }
    >
      <h2 className="font-semibold">Set stock and price</h2>
      <p className="text-small text-ink-muted">
        Adds the product to the event, or replaces its total stock and price.
        Choosing a product already on the event fills in its current values.
      </p>
      <SelectField
        label="Product"
        options={productOptions([...byId.values()])}
        error={errors.productId?.message}
        required
        {...register('productId', {
          onChange: (picked: ChangeEvent<HTMLSelectElement>) => {
            const current = currentValues(
              entries.find((entry) => entry.product_id === picked.target.value),
            );
            setValue('total', current.total);
            setValue('price', current.price);
            setValue('status', current.status);
          },
        })}
      />
      <TextField
        label="Total stock"
        inputMode="numeric"
        error={errors.total?.message}
        required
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
  entries,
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
      onChange={change.forget}
      className="flex flex-col gap-3 rounded-card border border-line bg-surface p-4"
      onSubmit={(submitted) =>
        void handleSubmit((input) => change.send(input, reset))(submitted)
      }
    >
      <h2 className="font-semibold">Adjust stock</h2>
      <p className="text-small text-ink-muted">
        Adds to or takes from the stock of a product already on this event.
      </p>
      <SelectField
        label="Product"
        options={productOptions(entries.map((entry) => entry.product))}
        error={errors.productId?.message}
        required
        {...register('productId')}
      />
      <TextField
        label="Change"
        hint="For example 10 or -5."
        error={errors.delta?.message}
        required
        {...register('delta')}
      />
      <TextField
        label="Reason"
        error={errors.reason?.message}
        required
        {...register('reason')}
      />
      <Outcome error={change.error} saved={change.data} />
      <Button type="submit" className="self-start" disabled={change.isPending}>
        Apply change
      </Button>
    </form>
  );
}
