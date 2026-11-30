import { useQuery } from '@tanstack/react-query';
import { z } from 'zod';
import { useSession } from '../session/useSession';

const configSchema = z.object({ adminUserIds: z.string() });

async function loadAdminUserIds(signal: AbortSignal): Promise<string[]> {
  const response = await fetch(
    new URL('/config.json', window.location.origin),
    { cache: 'no-cache', signal },
  );
  const { adminUserIds } = configSchema.parse(await response.json());
  return adminUserIds
    .split(',')
    .map((id) => id.trim().toLowerCase())
    .filter(Boolean);
}

export type AdminAccess = 'checking' | 'granted' | 'denied';

export function useAdminAccess(): AdminAccess {
  const session = useSession();
  const { data, isPending } = useQuery({
    queryKey: ['runtime-config', 'admin-user-ids'],
    queryFn: ({ signal }) => loadAdminUserIds(signal),
    staleTime: Number.POSITIVE_INFINITY,
    enabled: session !== null,
  });

  if (!session) {
    return 'denied';
  }
  if (isPending) {
    return 'checking';
  }
  return data?.includes(session.userId.toLowerCase()) ? 'granted' : 'denied';
}
