export const BOOKING_STATUSES = ['PENDING', 'CONFIRMED', 'COMPLETED', 'CANCELLED'] as const;

export type BookingStatus = (typeof BOOKING_STATUSES)[number];

export const BOOKING_STATUS_FILTERS = ['all', ...BOOKING_STATUSES] as const;

export type BookingStatusFilter = (typeof BOOKING_STATUS_FILTERS)[number];

/** Booking row returned by `GET /api/salon/:slug/bookings/my`. */
export type Booking = {
  id: string;
  displayId: number;
  userId: string;
  userName: string;
  customerId: string;
  branchId: string;
  branchName: string;
  branchTimezone: string;
  serviceId: string;
  serviceName: string;
  professionalId: string | null;
  professionalName: string | null;
  scheduledAt: string;
  status: BookingStatus;
  totalPrice: string;
  currency: string;
  createdAt: string;
  updatedAt: string | null;
};

export type BookingsList = {
  bookings: Booking[];
  total: number;
  page: number;
  limit: number;
};
