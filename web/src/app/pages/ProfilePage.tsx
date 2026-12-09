import { Link } from 'react-router';
import { Profile } from '@/features/auth/components/Profile';
import { MembershipCard } from '@/features/membership/components/MembershipCard';
import { StarHistory } from '@/features/membership/components/StarHistory';
import { useOffsetParam } from '@/shared/lib/useOffsetParam';
import { useSession } from '@/shared/session/useSession';
import { PageHeading } from '@/shared/ui/PageHeading';

const shortcuts = [
  {
    to: '/bookings',
    title: 'View my bookings',
    text: 'Seats you booked and their status.',
  },
  {
    to: '/orders',
    title: 'View my orders',
    text: 'Food, drinks and more you ordered.',
  },
];

export function ProfilePage() {
  const session = useSession();
  const [offset, setOffset] = useOffsetParam();

  return (
    <div className="flex flex-col gap-4">
      <PageHeading title="Your profile" />
      {session && <Profile userId={session.userId} />}
      {session && <MembershipCard />}
      {session && <StarHistory offset={offset} onOffsetChange={setOffset} />}
      <ul className="grid max-w-2xl gap-3 sm:grid-cols-2">
        {shortcuts.map((shortcut) => (
          <li key={shortcut.to}>
            <Link
              to={shortcut.to}
              className="flex h-full flex-col gap-1 rounded-xl border border-slate-200 bg-white p-4 hover:border-brand-700 focus-visible:outline-2 focus-visible:outline-brand-700"
            >
              <span className="font-semibold">{shortcut.title}</span>
              <span className="text-sm text-slate-600">{shortcut.text}</span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
