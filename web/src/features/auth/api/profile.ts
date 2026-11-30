import { useQuery } from '@tanstack/react-query';
import { z } from 'zod';
import { request } from '@/shared/api/http';

const userSchema = z.object({ id: z.string(), email: z.string() });

export function useUser(userId: string) {
  return useQuery({
    queryKey: ['users', userId],
    queryFn: ({ signal }) =>
      request(`/users/${encodeURIComponent(userId)}`, {
        schema: userSchema,
        signal,
      }),
  });
}
