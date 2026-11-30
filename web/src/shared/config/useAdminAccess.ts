import { useQuery } from '@tanstack/react-query';
import { z } from 'zod';
import { useSession } from '../session/useSession';

const configSchema = z.object({ adminUserIds: z.string() });

async function loadAdminUserIds(signal: AbortSignal): Promise<string[]> {
  const response = await fetch(
    new URL('/config.json', window.location.origin),
    { cache: 'no-cache', signal },
  );
  if (!response.ok) {
    throw new Error(`configuration answered ${response.status}`);
  }
  const { adminUserIds } = configSchema.parse(await response.json());
  return adminUserIds
    .split(',')
    .map((id) => id.trim().toLowerCase())
    .filter(Boolean);
}

type Access = 'checking' | 'granted' | 'denied' | 'unavailable';

export interface AdminAccess {
  access: Access;
  retry: () => void;
}

export function useAdminAccess(): AdminAccess {
  const session = useSession();
  const { data, isPending, refetch } = useQuery({
    queryKey: ['runtime-config', 'admin-user-ids'],
    queryFn: ({ signal }) => loadAdminUserIds(signal),
    staleTime: Number.POSITIVE_INFINITY,
    enabled: session !== null,
  });

  const retry = () => void refetch();

  if (!session) {
    return { access: 'denied', retry };
  }
  if (isPending) {
    return { access: 'checking', retry };
  }
  if (!data) {
    return { access: 'unavailable', retry };
  }
  const listed = data.includes(session.userId.toLowerCase());
  return { access: listed ? 'granted' : 'denied', retry };
}
