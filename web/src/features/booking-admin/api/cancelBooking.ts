import { useMutation, useQueryClient } from '@tanstack/react-query';
import { request } from '@/shared/api/http';
import { adminBookingSchema } from '../model/booking';
import { adminBookingsKey } from './adminBookings';

export function useCancelBooking(bookingId: string) {
  const client = useQueryClient();

  return useMutation({
    mutationFn: (note: string) =>
      request(`/admin/bookings/${encodeURIComponent(bookingId)}/cancel`, {
        method: 'POST',
        body: { note },
        schema: adminBookingSchema,
      }),
    onSuccess: (booking) =>
      client.setQueryData([...adminBookingsKey, 'detail', bookingId], booking),
    onSettled: () => client.invalidateQueries({ queryKey: adminBookingsKey }),
  });
}
