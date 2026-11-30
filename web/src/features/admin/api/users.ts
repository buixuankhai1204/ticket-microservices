import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { request } from '@/shared/api/http';
import { pageOf } from '@/shared/api/page';
import { userSchema } from '@/shared/users/user';

export function useUserList(offset: number) {
  return useQuery({
    queryKey: ['admin', 'users', offset],
    queryFn: ({ signal }) =>
      request('/users', {
        query: { limit: 20, offset },
        schema: pageOf(userSchema),
        signal,
      }),
    placeholderData: keepPreviousData,
  });
}
