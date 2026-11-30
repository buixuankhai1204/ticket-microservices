import { UserTable } from '@/features/admin/components/UserTable';
import { useOffsetParam } from '@/shared/lib/useOffsetParam';
import { PageHeading } from '@/shared/ui/PageHeading';

export function UsersPage() {
  const [offset, setOffset] = useOffsetParam();

  return (
    <div className="flex flex-col gap-4">
      <PageHeading title="Users" />
      <UserTable offset={offset} onOffsetChange={setOffset} />
    </div>
  );
}
