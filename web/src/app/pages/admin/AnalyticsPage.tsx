import { useSearchParams } from 'react-router';
import { EventStats } from '@/features/admin/components/EventStats';
import { UserRegistration } from '@/features/admin/components/UserRegistration';
import { useRecentEvents } from '@/features/events/api/events';
import { Button } from '@/shared/ui/Button';
import { ErrorState } from '@/shared/ui/ErrorState';
import { PageHeading } from '@/shared/ui/PageHeading';
import { SelectField } from '@/shared/ui/SelectField';
import { TextField } from '@/shared/ui/TextField';

export function AnalyticsPage() {
  const [params, setParams] = useSearchParams();
  const eventId = params.get('event') ?? '';
  const userId = params.get('user') ?? '';
  const events = useRecentEvents();

  const show = (name: string, value: string) => {
    setParams((current) => {
      const next = new URLSearchParams(current);
      if (value) {
        next.set(name, value);
      } else {
        next.delete(name);
      }
      return next;
    });
  };

  return (
    <div className="flex flex-col gap-6">
      <PageHeading title="Analytics" />

      <section aria-label="Event bookings" className="flex flex-col gap-3">
        <h2 className="text-xl font-semibold">Event bookings</h2>
        {events.error && (
          <ErrorState error={events.error} onRetry={() => events.refetch()} />
        )}
        <SelectField
          label="Event"
          hint="The 100 newest events."
          value={eventId}
          onChange={(change) => show('event', change.target.value)}
          options={[
            { value: '', label: 'Choose an event' },
            ...(events.data ?? []).map((event) => ({
              value: event.id,
              label: event.name,
            })),
          ]}
        />
        {eventId && <EventStats eventId={eventId} />}
      </section>

      <section aria-label="User registration" className="flex flex-col gap-3">
        <h2 className="text-xl font-semibold">User registration</h2>
        <form
          key={userId}
          className="flex flex-wrap items-end gap-3"
          onSubmit={(submitted) => {
            submitted.preventDefault();
            const entered = new FormData(submitted.currentTarget).get('user');
            show('user', String(entered ?? '').trim());
          }}
        >
          <div className="min-w-64 flex-1">
            <TextField label="User ID" name="user" defaultValue={userId} />
          </div>
          <Button type="submit">Look up</Button>
        </form>
        {userId && <UserRegistration userId={userId} />}
      </section>
    </div>
  );
}
