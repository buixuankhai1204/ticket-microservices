import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { z } from 'zod';
import { request } from '@/shared/api/http';
import { pageOf } from '@/shared/api/page';
import { membershipKeys } from './membership';

export const STAR_HISTORY_PAGE_SIZE = 20;

export const starTransactionSchema = z.object({
  id: z.string(),
  kind: z.enum(['earned', 'revoked', 'redeemed', 'refunded']),
  stars: z.number().int(),
  booking_id: z.string(),
  event_id: z.string().nullable(),
  created_at: z.string(),
});

export type StarTransaction = z.infer<typeof starTransactionSchema>;

export function useStarTransactions(offset: number) {
  return useQuery({
    queryKey: membershipKeys.history(offset),
    queryFn: ({ signal }) =>
      request('/membership/transactions', {
        query: { limit: STAR_HISTORY_PAGE_SIZE, offset },
        schema: pageOf(starTransactionSchema),
        signal,
      }),
    placeholderData: keepPreviousData,
  });
}
