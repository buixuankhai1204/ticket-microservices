import { Link } from 'react-router';
import { hasStatus } from '@/shared/api/errors';
import { EmptyState } from '@/shared/ui/EmptyState';
import { Pagination } from '@/shared/ui/Pagination';
import { RefreshError } from '@/shared/ui/RefreshError';
import { LoadingState } from '@/shared/ui/Skeleton';
import { Table } from '@/shared/ui/Table';
import { useUserList } from '../api/users';
import { AdminError } from './AdminError';

interface UserTableProps {
  offset: number;
  onOffsetChange: (offset: number) => void;
}

export function UserTable({ offset, onOffsetChange }: UserTableProps) {
  const { data, error, isPending, refetch } = useUserList(offset);

  if (isPending) {
    return <LoadingState label="Loading users" />;
  }
  if (!data || hasStatus(error, 403)) {
    return <AdminError error={error} onRetry={() => refetch()} />;
  }

  return (
    <div className="flex flex-col gap-4">
      {error && (
        <RefreshError
          what="The user list"
          error={error}
          onRetry={() => refetch()}
        />
      )}
      {data.data.length === 0 ? (
        <EmptyState title="No users on this page" />
      ) : (
        <Table label="Users" columns={['Email', 'User ID', 'Registration']}>
          {data.data.map((user) => (
            <tr key={user.id}>
              <td className="break-all">{user.email}</td>
              <td className="break-all">
                <code>{user.id}</code>
              </td>
              <td>
                <Link
                  to={`/admin/analytics?${new URLSearchParams({ user: user.id })}`}
                  aria-label={`Registration of ${user.email}`}
                  className="font-medium underline"
                >
                  View
                </Link>
              </td>
            </tr>
          ))}
        </Table>
      )}
      <Pagination page={data.pagination} onChange={onOffsetChange} />
    </div>
  );
}
