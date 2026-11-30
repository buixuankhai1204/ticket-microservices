import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Button } from '@/shared/ui/Button';
import { ConfirmDialog } from '@/shared/ui/ConfirmDialog';
import { ErrorState } from '@/shared/ui/ErrorState';
import { useToast } from '@/shared/ui/toast';
import { menuKey } from '../api/menu';
import { cancelOrder, orderKeys, type Order } from '../api/orders';

export function CancelOrder({ order }: { order: Order }) {
  const client = useQueryClient();
  const toast = useToast();
  const [asking, setAsking] = useState(false);
  const cancel = useMutation({
    mutationFn: cancelOrder,
    onMutate: (orderId) =>
      client.cancelQueries({ queryKey: orderKeys.detail(orderId) }),
    onSuccess: (cancelled) => {
      client.setQueryData(orderKeys.detail(cancelled.id), cancelled);
      void client.invalidateQueries({ queryKey: orderKeys.lists });
      void client.invalidateQueries({
        queryKey: menuKey(cancelled.ticketed_event_id),
      });
      toast('Order cancelled.');
    },
    onSettled: () => setAsking(false),
  });

  if (order.status === 'cancelled') {
    return null;
  }

  return (
    <div className="flex flex-col items-start gap-2">
      {cancel.error && <ErrorState error={cancel.error} />}
      <Button variant="danger" onClick={() => setAsking(true)}>
        Cancel order
      </Button>
      <ConfirmDialog
        open={asking}
        title="Cancel this order?"
        description="The items go back on sale. This cannot be undone."
        confirmLabel="Yes, cancel it"
        dismissLabel="Keep order"
        busy={cancel.isPending}
        onConfirm={() => cancel.mutate(order.id)}
        onDismiss={() => setAsking(false)}
      />
    </div>
  );
}
