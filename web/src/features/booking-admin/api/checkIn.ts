import { useMutation, useQueryClient } from '@tanstack/react-query';
import { request } from '@/shared/api/http';
import { adminBookingSchema } from '../model/booking';
import { adminBookingsKey } from './adminBookings';

export function useCheckIn(eventId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (bookingId: string) =>
      request(`/admin/bookings/${encodeURIComponent(bookingId)}/check-in`, {
        method: 'POST',
        body: { event_id: eventId },
        schema: adminBookingSchema,
      }),
    onSettled: () => {
      void client.invalidateQueries({ queryKey: adminBookingsKey });
    },
  });
}
