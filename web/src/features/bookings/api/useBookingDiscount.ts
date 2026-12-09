import { useMutation, useQueryClient } from '@tanstack/react-query';
import {
  bookingKeys,
  removeDiscount,
  requestDiscount,
  type Booking,
} from './bookings';

export function useBookingDiscount(bookingId: string) {
  const client = useQueryClient();
  const key = bookingKeys.detail(bookingId);
  const onSuccess = (booking: Booking) => {
    client.setQueryData(key, booking);
    void client.invalidateQueries({ queryKey: bookingKeys.lists });
  };
  const onError = () => {
    void client.invalidateQueries({ queryKey: key });
  };
  const onMutate = () => client.cancelQueries({ queryKey: key });

  const request = useMutation({
    mutationFn: (stars: number) => requestDiscount(bookingId, stars),
    onMutate,
    onSuccess,
    onError,
  });
  const remove = useMutation({
    mutationFn: () => removeDiscount(bookingId),
    onMutate,
    onSuccess,
    onError,
  });

  return { request, remove };
}
