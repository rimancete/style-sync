import { useQuery } from '~/hooks';

import type { BookingsList } from './types';

export function useGetMyBookings(slug: string) {
  return useQuery<BookingsList>({
    endpoint: `/api/salon/${slug}/bookings/my`,
    queryKey: ['bookings', 'mine', slug],
  });
}
