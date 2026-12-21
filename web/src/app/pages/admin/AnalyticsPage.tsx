import { useState } from 'react';
import { useSearchParams } from 'react-router';
import { z } from 'zod';
import { EventStats } from '@/features/admin/components/EventStats';
import { UserRegistration } from '@/features/admin/components/UserRegistration';
import { Button } from '@/shared/ui/Button';
import { PageHeading } from '@/shared/ui/PageHeading';
import { TextField } from '@/shared/ui/TextField';
import { EventPicker } from './EventPicker';

const USER_ID_HELP =
  'Enter a user ID such as 123e4567-e89b-12d3-a456-426614174000.';

const isUserId = (value: string) => z.guid().safeParse(value).success;

function UserLookup({
  userId,
  onLookUp,
}: {
  userId: string;
  onLookUp: (userId: string) => void;
}) {
  const [rejected, setRejected] = useState(userId !== '' && !isUserId(userId));

  return (
    <>
      <form
        noValidate
        className="flex flex-wrap items-start gap-3"
        onSubmit={(submitted) => {
          submitted.preventDefault();
          const entered = String(
            new FormData(submitted.currentTarget).get('user') ?? '',
          ).trim();
          const usable = entered === '' || isUserId(entered);
          setRejected(!usable);
          if (usable) {
            onLookUp(entered);
          }
        }}
      >
        <div className="min-w-64 flex-1">
          <TextField
            label="User ID"
            name="user"
            defaultValue={userId}
            error={rejected ? USER_ID_HELP : undefined}
          />
        </div>
        <Button type="submit" className="mt-6">
          Look up
        </Button>
      </form>
      {isUserId(userId) && <UserRegistration userId={userId} />}
    </>
  );
}

export function AnalyticsPage() {
  const [params, setParams] = useSearchParams();
  const eventId = params.get('event') ?? '';
  const userId = params.get('user') ?? '';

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
        <h2 className="text-title font-semibold">Event bookings</h2>
        <EventPicker value={eventId} onChange={(id) => show('event', id)}>
          <EventStats eventId={eventId} />
        </EventPicker>
      </section>

      <section aria-label="User registration" className="flex flex-col gap-3">
        <h2 className="text-title font-semibold">User registration</h2>
        <UserLookup
          key={userId}
          userId={userId}
          onLookUp={(id) => show('user', id)}
        />
      </section>
    </div>
  );
}
