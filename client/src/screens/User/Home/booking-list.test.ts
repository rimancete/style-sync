import { describe, expect, it } from 'vitest';

import type { Booking } from '~/api/bookings/types';

import {
  bookingSearchValues,
  canCancelBooking,
  compareBookings,
  formatBookingPrice,
  formatBookingSchedule,
} from './booking-list';

const NOW = Date.parse('2026-08-20T12:00:00.000Z');
const SOON = '2026-08-20T18:40:00.000Z';
const LATER = '2026-08-21T13:40:00.000Z';
const PAST = '2026-08-19T18:40:00.000Z';

function booking(
  overrides: Partial<Booking> & Pick<Booking, 'id' | 'status' | 'scheduledAt'>
): Booking {
  return {
    displayId: 1,
    userId: 'user-1',
    userName: 'Client',
    customerId: 'customer-1',
    branchId: 'branch-1',
    branchName: 'Downtown',
    branchTimezone: 'UTC',
    serviceId: 'service-1',
    serviceName: 'Haircut',
    professionalId: 'pro-1',
    professionalName: 'Mia',
    totalPrice: '85.00',
    currency: 'BRL',
    createdAt: '2026-08-01T00:00:00.000Z',
    updatedAt: null,
    ...overrides,
  };
}

describe('compareBookings', () => {
  it('puts future active bookings first, soonest first, then the rest newest first', () => {
    const rows = [
      booking({ id: 'completed', status: 'COMPLETED', scheduledAt: LATER }),
      booking({ id: 'later', status: 'CONFIRMED', scheduledAt: LATER }),
      booking({ id: 'past', status: 'PENDING', scheduledAt: PAST }),
      booking({ id: 'soon', status: 'PENDING', scheduledAt: SOON }),
      booking({ id: 'cancelled', status: 'CANCELLED', scheduledAt: SOON }),
    ];

    const ordered = [...rows].sort((left, right) => compareBookings(left, right, NOW));

    expect(ordered.map((row) => row.id)).toEqual([
      'soon',
      'later',
      'completed',
      'cancelled',
      'past',
    ]);
  });
});

describe('canCancelBooking', () => {
  it('allows only a future pending or confirmed booking', () => {
    expect(canCancelBooking(booking({ id: '1', status: 'PENDING', scheduledAt: SOON }), NOW)).toBe(
      true
    );
    expect(
      canCancelBooking(booking({ id: '2', status: 'CONFIRMED', scheduledAt: SOON }), NOW)
    ).toBe(true);
    expect(canCancelBooking(booking({ id: '3', status: 'PENDING', scheduledAt: PAST }), NOW)).toBe(
      false
    );
    expect(
      canCancelBooking(booking({ id: '4', status: 'COMPLETED', scheduledAt: SOON }), NOW)
    ).toBe(false);
    expect(
      canCancelBooking(booking({ id: '5', status: 'CANCELLED', scheduledAt: SOON }), NOW)
    ).toBe(false);
  });
});

describe('formatBookingSchedule', () => {
  it('formats the instant in the branch timezone', () => {
    const formatted = formatBookingSchedule(SOON, 'America/Sao_Paulo', 'en-US');

    expect(formatted).toContain('15:40');
    expect(formatBookingSchedule(SOON, 'UTC', 'en-US')).toContain('18:40');
    expect(formatBookingSchedule(SOON, 'America/Sao_Paulo', 'pt-BR')).toMatch(/agosto/i);
  });
});

describe('bookingSearchValues', () => {
  it('uses the any-professional label only when the booking has no professional', () => {
    const open = booking({
      id: 'open',
      status: 'PENDING',
      scheduledAt: SOON,
      professionalId: null,
      professionalName: null,
    });
    const named = booking({ id: 'named', status: 'PENDING', scheduledAt: SOON });

    expect(bookingSearchValues(open, 'any professional')).toEqual([
      'Haircut',
      'Downtown',
      'any professional',
    ]);
    expect(bookingSearchValues(named, 'any professional')).toEqual(['Haircut', 'Downtown', 'Mia']);
  });
});

describe('formatBookingPrice', () => {
  it('formats the snapshotted price in the salon currency', () => {
    expect(formatBookingPrice('85.00', 'BRL', 'pt-BR')).toMatch(/R\$\s?85,00/);
  });
});
