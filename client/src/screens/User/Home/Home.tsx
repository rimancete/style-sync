import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { api } from '~/api';
import { BOOKING_STATUSES, type Booking, type BookingStatusFilter } from '~/api/bookings/types';
import { DataList } from '~/components/DataList';
import {
  Panel,
  PanelContent,
  PanelDescription,
  PanelHeader,
  PanelTitle,
} from '~/components/ui/panel';

import {
  bookingSearchValues,
  bookingStatusValue,
  canCancelBooking,
  compareBookings,
} from './booking-list';
import { BookingCard } from './components/BookingCard';
import { BookingFilters } from './components/BookingFilters';
import { CancelBookingDialog } from './components/CancelBookingDialog';

const HTTP_NOT_FOUND = 404;
const HTTP_CONFLICT = 409;

type UserHomeScreenProps = {
  slug: string;
};

export function UserHomeScreen({ slug }: UserHomeScreenProps) {
  const { t, i18n } = useTranslation('booking');
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState<BookingStatusFilter>('all');
  const [pendingCancel, setPendingCancel] = useState<Booking | null>(null);
  const [cancelError, setCancelError] = useState<string | null>(null);
  const list = api.bookings.mine(slug);
  const cancel = api.bookings.cancel(slug);
  const bookings = list.data?.bookings ?? [];

  const statusItems = [
    { value: 'all', label: t('status.all') },
    ...BOOKING_STATUSES.map((value) => ({ value, label: t(`status.${value}`) })),
  ];

  function openCancel(booking: Booking) {
    setCancelError(null);
    setPendingCancel(booking);
  }

  function handleDialogChange(open: boolean) {
    if (!open) {
      setPendingCancel(null);
      setCancelError(null);
    }
  }

  function confirmCancel() {
    if (!pendingCancel) {
      return;
    }

    cancel.mutate(
      { id: pendingCancel.id },
      {
        onSuccess: () => {
          setPendingCancel(null);
          setCancelError(null);
        },
        onError: (error) => {
          setCancelError(cancelFailureMessage(error.status));
          void list.refetch();
        },
      }
    );
  }

  function cancelFailureMessage(statusCode: number): string {
    if (statusCode === HTTP_NOT_FOUND) {
      return t('errors.notFound');
    }

    if (statusCode === HTTP_CONFLICT) {
      return t('errors.cannotCancel');
    }

    return t('common:common.error');
  }

  return (
    <Panel>
      <PanelHeader>
        <PanelTitle as="h1">{t('title')}</PanelTitle>
        <PanelDescription>{t('subtitle')}</PanelDescription>
      </PanelHeader>
      <PanelContent className="space-y-4">
        <BookingFilters
          search={search}
          status={status}
          statusItems={statusItems}
          searchLabel={t('searchLabel')}
          searchPlaceholder={t('searchPlaceholder')}
          statusLabel={t('statusLabel')}
          onSearchChange={setSearch}
          onStatusChange={setStatus}
        />
        {list.error ? (
          <p role="alert">{t('common:common.error')}</p>
        ) : (
          <DataList
            data={bookings}
            isLoading={list.isLoading}
            search={search}
            filter={status === 'all' ? '' : status}
            getSearchValues={(booking) => bookingSearchValues(booking, t('anyProfessional'))}
            getFilterValue={bookingStatusValue}
            compare={compareBookings}
            getRowId={(booking) => booking.id}
            listLabel={t('listLabel')}
            loading={<p className="w-full text-center italic">{t('loading')}</p>}
            empty={<p className="w-full text-center italic">{t('empty')}</p>}
            noResults={<p className="w-full text-center italic">{t('noResults')}</p>}
            renderRow={(booking, index) => (
              <BookingCard
                booking={booking}
                highlighted={index === 0 && canCancelBooking(booking)}
                language={i18n.language}
                statusLabel={t(`status.${booking.status}`)}
                professionalLabel={booking.professionalName ?? t('anyProfessional')}
                cancelLabel={t('cancelNamed', { service: booking.serviceName })}
                onCancel={canCancelBooking(booking) ? () => openCancel(booking) : undefined}
              />
            )}
          />
        )}
      </PanelContent>
      <CancelBookingDialog
        booking={pendingCancel}
        errorMessage={cancelError}
        isPending={cancel.isPending}
        title={t('cancelDialog.title')}
        description={t('cancelDialog.description')}
        confirmLabel={t('cancelDialog.confirm')}
        dismissLabel={t('cancelDialog.dismiss')}
        onOpenChange={handleDialogChange}
        onConfirm={confirmCancel}
      />
    </Panel>
  );
}
