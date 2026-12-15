import {
  useMutation,
  useMutationState,
  useQueryClient,
  type MutationFilters,
  type MutationState,
} from '@tanstack/react-query';
import { useCallback, useEffect } from 'react';
import { hasStatus } from '@/shared/api/errors';
import { request } from '@/shared/api/http';
import { adminBookingSchema, type AdminBooking } from '../model/booking';
import { adminBookingsKey } from './adminBookings';

const checkInsKey = ['admin', 'check-in'] as const;

function checkInKey(eventId: string) {
  return [...checkInsKey, eventId];
}

function postCheckIn(bookingId: string, eventId: string) {
  return request(`/admin/bookings/${encodeURIComponent(bookingId)}/check-in`, {
    method: 'POST',
    body: { event_id: eventId },
    schema: adminBookingSchema,
  });
}

export function useCheckingEventId(): string | undefined {
  const [eventId] = useMutationState({
    filters: { mutationKey: checkInsKey, status: 'pending' },
    select: (mutation) =>
      String(mutation.options.mutationKey?.[checkInsKey.length]),
  });
  return eventId;
}

export function useCheckIns(eventId: string) {
  const client = useQueryClient();
  const { mutate } = useMutation({
    mutationKey: checkInKey(eventId),
    scope: { id: `check-in-${eventId}` },
    gcTime: Infinity,
    mutationFn: (bookingId: string) => postCheckIn(bookingId, eventId),
    onSettled: () => {
      void client.invalidateQueries({ queryKey: adminBookingsKey });
    },
  });
  const scans = useMutationState({
    filters: { mutationKey: checkInKey(eventId) },
    select: (mutation) => {
      const state = mutation.state as MutationState<
        AdminBooking,
        Error,
        string
      >;
      return {
        id: mutation.mutationId,
        bookingId: state.variables ?? '',
        booking: state.data,
        error: state.error,
      };
    },
  });

  const forget = useCallback(
    (predicate?: MutationFilters['predicate']) => {
      const cache = client.getMutationCache();
      cache
        .findAll({ mutationKey: checkInKey(eventId), predicate })
        .forEach((mutation) => cache.remove(mutation));
    },
    [client, eventId],
  );

  useEffect(
    () => () => forget((mutation) => hasStatus(mutation.state.error, 403)),
    [forget],
  );

  const scan = (bookingId: string) => {
    if (!client.isMutating({ mutationKey: checkInKey(eventId) })) {
      forget();
    }
    mutate(bookingId);
  };

  return { scans, scan };
}

export function useCheckInBooking(bookingId: string, eventId: string) {
  const client = useQueryClient();

  return useMutation({
    mutationFn: () => postCheckIn(bookingId, eventId),
    onSuccess: (booking) =>
      client.setQueryData([...adminBookingsKey, 'detail', bookingId], booking),
    onSettled: () => client.invalidateQueries({ queryKey: adminBookingsKey }),
  });
}
