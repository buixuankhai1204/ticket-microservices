import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { hasStatus, isOutcomeUnknown } from '@/shared/api/errors';
import { Button } from '@/shared/ui/Button';
import { ConfirmDialog } from '@/shared/ui/ConfirmDialog';
import { ErrorState } from '@/shared/ui/ErrorState';
import { NoAccess } from '@/shared/ui/NoAccess';
import { useToast } from '@/shared/ui/toast';
import { adminEventsKey, changeEventStatus } from '../api/events';
import type { LifecycleAction } from '../model/actions';

const copy: Record<
  LifecycleAction,
  Record<'label' | 'title' | 'description' | 'confirm' | 'done', string>
> = {
  publish: {
    label: 'Publish',
    title: 'Publish this event?',
    description:
      'Buyers will see it and can book seats. It cannot go back to draft.',
    confirm: 'Yes, publish it',
    done: 'Event published.',
  },
  pause: {
    label: 'Pause sales',
    title: 'Pause sales?',
    description:
      'The event stays visible, but new bookings are refused until you resume.',
    confirm: 'Yes, pause sales',
    done: 'Sales paused.',
  },
  resume: {
    label: 'Resume sales',
    title: 'Resume sales?',
    description: 'Buyers can book seats again.',
    confirm: 'Yes, resume sales',
    done: 'Sales resumed.',
  },
};

interface LifecycleActionsProps {
  eventId: string;
  actions: LifecycleAction[];
  onChanged: () => void;
}

export function LifecycleActions({
  eventId,
  actions,
  onChanged,
}: LifecycleActionsProps) {
  const client = useQueryClient();
  const toast = useToast();
  const [asked, setAsked] = useState<LifecycleAction>('publish');
  const [asking, setAsking] = useState(false);
  const change = useMutation({
    mutationFn: (action: LifecycleAction) => changeEventStatus(eventId, action),
    onSuccess: (_, action) => toast(copy[action].done),
    onSettled: async () => {
      onChanged();
      await client.invalidateQueries({ queryKey: adminEventsKey });
      setAsking(false);
    },
  });

  return (
    <div className="flex flex-col items-start gap-2">
      {change.error &&
        (hasStatus(change.error, 403) ? (
          <NoAccess />
        ) : (
          <ErrorState
            error={change.error}
            message={
              isOutcomeUnknown(change.error)
                ? 'We could not confirm the change. Check the status before you try again.'
                : undefined
            }
          />
        ))}
      <div className="flex flex-wrap gap-2">
        {actions.map((action) => (
          <Button
            key={action}
            onClick={() => {
              setAsked(action);
              setAsking(true);
            }}
          >
            {copy[action].label}
          </Button>
        ))}
      </div>
      <ConfirmDialog
        open={asking}
        title={copy[asked].title}
        description={copy[asked].description}
        confirmLabel={change.isPending ? 'Saving…' : copy[asked].confirm}
        dismissLabel="Not now"
        busy={change.isPending}
        onConfirm={() => change.mutate(asked)}
        onDismiss={() => setAsking(false)}
      />
    </div>
  );
}
