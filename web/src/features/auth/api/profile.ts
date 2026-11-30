import { useQuery } from '@tanstack/react-query';
import { request } from '@/shared/api/http';
import { userSchema } from '@/shared/users/user';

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
