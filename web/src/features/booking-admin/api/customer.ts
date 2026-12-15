import { useQuery } from '@tanstack/react-query';
import { request } from '@/shared/api/http';
import { userSchema } from '@/shared/users/user';

export function useCustomer(userId: string) {
  return useQuery({
    queryKey: ['admin', 'customers', userId],
    queryFn: ({ signal }) =>
      request(`/users/${encodeURIComponent(userId)}`, {
        schema: userSchema,
        signal,
      }),
  });
}
