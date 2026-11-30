import { useQueryClient } from '@tanstack/react-query';
import { useSearchParams } from 'react-router';
import { menuKey } from '@/features/addons/api/menu';
import {
  eventInventoryKey,
  useEventInventory,
  useSellableProducts,
} from '@/features/admin/api/inventory';
import { AdminError } from '@/features/admin/components/AdminError';
import { InventoryTable } from '@/features/admin/components/InventoryTable';
import {
  AdjustStockForm,
  SetStockForm,
} from '@/features/admin/components/StockForms';
import { useRecentEvents } from '@/features/events/api/events';
import { ErrorState } from '@/shared/ui/ErrorState';
import { PageHeading } from '@/shared/ui/PageHeading';
import { SelectField } from '@/shared/ui/SelectField';
import { LoadingState } from '@/shared/ui/Skeleton';

function EventStock({ eventId }: { eventId: string }) {
  const client = useQueryClient();
  const products = useSellableProducts();
  const inventory = useEventInventory(eventId);

  if (products.isPending || inventory.isPending) {
    return <LoadingState label="Loading stock" />;
  }
  if (!inventory.data) {
    return (
      <AdminError error={inventory.error} onRetry={() => inventory.refetch()} />
    );
  }
  if (!products.data) {
    return (
      <AdminError error={products.error} onRetry={() => products.refetch()} />
    );
  }
  const changed = () => {
    void client.invalidateQueries({ queryKey: eventInventoryKey(eventId) });
    void client.invalidateQueries({ queryKey: menuKey(eventId) });
  };

  return (
    <>
      <h2 className="font-semibold">Stock for this event</h2>
      {inventory.error && (
        <AdminError
          error={inventory.error}
          message="The stock could not be refreshed and may be out of date."
          onRetry={() => inventory.refetch()}
        />
      )}
      <InventoryTable entries={inventory.data} />
      <div className="grid grid-cols-1 items-start gap-4 sm:grid-cols-2">
        <SetStockForm
          eventId={eventId}
          entries={inventory.data}
          sellable={products.data}
          onChanged={changed}
        />
        <AdjustStockForm
          eventId={eventId}
          entries={inventory.data}
          onChanged={changed}
        />
      </div>
    </>
  );
}

export function InventoryPage() {
  const [params, setParams] = useSearchParams();
  const eventId = params.get('event') ?? '';
  const events = useRecentEvents();

  return (
    <div className="flex flex-col gap-4">
      <PageHeading title="Stock" />
      {events.error && (
        <ErrorState error={events.error} onRetry={() => events.refetch()} />
      )}
      <SelectField
        label="Event"
        hint="The 100 newest events."
        value={eventId}
        onChange={(change) =>
          setParams(change.target.value ? { event: change.target.value } : {})
        }
        options={[
          { value: '', label: 'Choose an event' },
          ...(events.data ?? []).map((event) => ({
            value: event.id,
            label: event.name,
          })),
        ]}
      />
      {eventId && <EventStock key={eventId} eventId={eventId} />}
    </div>
  );
}
