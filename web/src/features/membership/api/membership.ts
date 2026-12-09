import { useQuery } from '@tanstack/react-query';
import { z } from 'zod';
import { request } from '@/shared/api/http';

export const tierSchema = z.enum(['bronze', 'silver', 'gold', 'platinum']);

export type Tier = z.infer<typeof tierSchema>;

export const membershipSchema = z.object({
  tier: tierSchema,
  balance: z.number().int(),
  qualifying_stars: z.number().int(),
  next_tier: z
    .object({
      tier: tierSchema,
      stars_needed: z.number().int(),
    })
    .nullable(),
  max_discount_percent: z.number().int(),
  redeem_step: z.object({
    stars: z.number().int(),
    percent: z.number().int(),
  }),
});

export type Membership = z.infer<typeof membershipSchema>;

export const membershipKeys = {
  all: ['membership'] as const,
  summary: ['membership', 'summary'] as const,
  history: (offset: number) => ['membership', 'history', offset] as const,
};

export function useMembership() {
  return useQuery({
    queryKey: membershipKeys.summary,
    queryFn: ({ signal }) =>
      request('/membership', { schema: membershipSchema, signal }),
  });
}
