import { useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router';
import { CreateEventForm } from '@/features/admin/components/CreateEventForm';
import { adminEventsKey } from '@/features/event-admin/api/events';
import { PageHeading } from '@/shared/ui/PageHeading';
import { useToast } from '@/shared/ui/toast';

export function CreateEventPage() {
  const client = useQueryClient();
  const navigate = useNavigate();
  const toast = useToast();

  return (
    <div className="flex flex-col gap-4">
      <PageHeading title="New event" />
      <CreateEventForm
        onUnknownOutcome={() => {
          void client.invalidateQueries({ queryKey: adminEventsKey });
        }}
        onCreated={({ event, seat_count }) => {
          void client.invalidateQueries({ queryKey: adminEventsKey });
          toast(
            `Saved ${event.name} as a draft with ${seat_count.toLocaleString('en')} seats.`,
          );
          void navigate(`/admin/events/${event.id}`);
        }}
      />
    </div>
  );
}
