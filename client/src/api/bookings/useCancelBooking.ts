import { useTranslation } from 'react-i18next';

import { useMutation } from '~/hooks';

type CancelBookingInput = {
  id: string;
};

export function useCancelBooking(slug: string) {
  const { t } = useTranslation('booking');

  return useMutation<null, CancelBookingInput>({
    endpoint: ({ id }) => `/api/salon/${slug}/bookings/${id}`,
    method: 'DELETE',
    showError: false,
    successMessage: t('cancelled'),
    invalidateQueries: [['bookings', 'mine', slug]],
  });
}
