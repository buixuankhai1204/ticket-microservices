import { Profile } from '@/features/auth/components/Profile';
import { useSession } from '@/shared/session/useSession';
import { PageHeading } from '@/shared/ui/PageHeading';

export function ProfilePage() {
  const session = useSession();

  return (
    <div className="flex flex-col gap-4">
      <PageHeading title="Your profile" />
      {session && <Profile userId={session.userId} />}
    </div>
  );
}
