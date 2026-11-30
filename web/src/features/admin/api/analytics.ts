import { useQuery } from '@tanstack/react-query';
import { z } from 'zod';
import { request } from '@/shared/api/http';

const eventStatsSchema = z.object({
  confirmed: z.number().int(),
  cancelled: z.number().int(),
});

export function useEventStats(eventId: string) {
  return useQuery({
    queryKey: ['admin', 'analytics', 'events', eventId],
    queryFn: ({ signal }) =>
      request(`/analytics/events/${encodeURIComponent(eventId)}`, {
        schema: eventStatsSchema,
        signal,
      }),
    staleTime: 0,
  });
}

const registrationSchema = z.object({
  email: z.string(),
  registered_at: z.string(),
  recorded_at: z.string(),
});

export function useUserRegistration(userId: string) {
  return useQuery({
    queryKey: ['admin', 'analytics', 'users', userId],
    queryFn: ({ signal }) =>
      request(`/analytics/users/${encodeURIComponent(userId)}`, {
        schema: registrationSchema,
        signal,
      }),
    staleTime: 0,
  });
}
