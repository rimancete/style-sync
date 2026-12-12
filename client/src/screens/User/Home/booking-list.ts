import type { Booking, BookingStatus } from '~/api/bookings/types';

const UPCOMING_STATUSES = new Set<BookingStatus>(['PENDING', 'CONFIRMED']);

/** 24-hour clock so the card shows the branch clock, not a 12-hour locale cycle. */
const SCHEDULE_FORMAT: Intl.DateTimeFormatOptions = {
  day: 'numeric',
  month: 'long',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
};

export function isUpcomingActive(booking: Booking, now = Date.now()): boolean {
  return UPCOMING_STATUSES.has(booking.status) && new Date(booking.scheduledAt).getTime() > now;
}

export function canCancelBooking(booking: Booking, now = Date.now()): boolean {
  return isUpcomingActive(booking, now);
}

/**
 * Future pending and confirmed appointments first, soonest first.
 * Everything else follows, newest first.
 */
export function compareBookings(left: Booking, right: Booking, now = Date.now()): number {
  const leftActive = isUpcomingActive(left, now);
  const rightActive = isUpcomingActive(right, now);

  if (leftActive !== rightActive) {
    return leftActive ? -1 : 1;
  }

  const leftTime = new Date(left.scheduledAt).getTime();
  const rightTime = new Date(right.scheduledAt).getTime();

  return leftActive ? leftTime - rightTime : rightTime - leftTime;
}

export function formatBookingSchedule(
  scheduledAt: string,
  timeZone: string,
  language: string
): string {
  return new Intl.DateTimeFormat(language, { ...SCHEDULE_FORMAT, timeZone }).format(
    new Date(scheduledAt)
  );
}

export function formatBookingPrice(amount: string, currency: string, language: string): string {
  return new Intl.NumberFormat(language, { style: 'currency', currency }).format(Number(amount));
}

export function bookingSearchValues(booking: Booking, anyProfessionalLabel: string): string[] {
  const professional = booking.professionalName ?? anyProfessionalLabel;

  return [booking.serviceName, booking.branchName, professional];
}

export function bookingStatusValue(booking: Booking): string {
  return booking.status;
}
