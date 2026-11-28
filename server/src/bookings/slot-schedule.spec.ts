import { evaluateSlot, type ClockSchedule } from './slot-schedule';

const openBranch: ClockSchedule = {
  startTime: '09:00',
  endTime: '18:00',
  isClosed: false,
};

const openProfessional: ClockSchedule = {
  startTime: '09:00',
  endTime: '18:00',
  isClosed: false,
  breakStartTime: '12:00',
  breakEndTime: '13:00',
};

const at = (iso: string): Date => new Date(iso);

describe('evaluateSlot', () => {
  const base = {
    branchSchedule: openBranch,
    professionalSchedule: openProfessional,
    durationMinutes: 30,
    professionalId: 'pro-1',
    bookings: [],
  };

  it('rejects a closed day and a missing branch schedule', () => {
    expect(
      evaluateSlot({
        ...base,
        branchSchedule: { ...openBranch, isClosed: true },
        startMinutes: 10 * 60,
        slotStart: at('2026-12-06T13:00:00.000Z'),
      }),
    ).toBe('branch_closed');

    expect(
      evaluateSlot({
        ...base,
        branchSchedule: null,
        startMinutes: 10 * 60,
        slotStart: at('2026-12-06T13:00:00.000Z'),
      }),
    ).toBe('branch_closed');
  });

  it('rejects a start before opening and a service that runs past closing', () => {
    expect(
      evaluateSlot({
        ...base,
        startMinutes: 8 * 60,
        slotStart: at('2026-12-02T11:00:00.000Z'),
      }),
    ).toBe('outside_branch_hours');

    expect(
      evaluateSlot({
        ...base,
        startMinutes: 17 * 60 + 45,
        slotStart: at('2026-12-02T20:45:00.000Z'),
      }),
    ).toBe('outside_branch_hours');
  });

  it('accepts a service that ends exactly at closing', () => {
    expect(
      evaluateSlot({
        ...base,
        professionalSchedule: {
          ...openProfessional,
          breakStartTime: null,
          breakEndTime: null,
        },
        startMinutes: 17 * 60 + 30,
        slotStart: at('2026-12-02T20:30:00.000Z'),
      }),
    ).toBeNull();
  });

  it('rejects a missing schedule, a day off, and a lunch overlap', () => {
    expect(
      evaluateSlot({
        ...base,
        professionalSchedule: null,
        startMinutes: 10 * 60,
        slotStart: at('2026-12-02T13:00:00.000Z'),
      }),
    ).toBe('professional_unavailable');

    expect(
      evaluateSlot({
        ...base,
        professionalSchedule: { ...openProfessional, isClosed: true },
        startMinutes: 10 * 60,
        slotStart: at('2026-12-02T13:00:00.000Z'),
      }),
    ).toBe('professional_unavailable');

    expect(
      evaluateSlot({
        ...base,
        startMinutes: 12 * 60,
        slotStart: at('2026-12-02T15:00:00.000Z'),
      }),
    ).toBe('professional_unavailable');
  });

  it('allows a service that ends as the break starts', () => {
    expect(
      evaluateSlot({
        ...base,
        startMinutes: 11 * 60 + 30,
        slotStart: at('2026-12-02T14:30:00.000Z'),
      }),
    ).toBeNull();
  });

  it('rejects an overlapping booking and ignores the booking being rescheduled', () => {
    const existing = {
      id: 'booking-1',
      professionalId: 'pro-1',
      scheduledAt: at('2026-12-02T13:00:00.000Z'),
      durationMinutes: 30,
    };

    expect(
      evaluateSlot({
        ...base,
        startMinutes: 10 * 60,
        slotStart: at('2026-12-02T13:00:00.000Z'),
        bookings: [existing],
      }),
    ).toBe('conflict');

    expect(
      evaluateSlot({
        ...base,
        startMinutes: 10 * 60,
        slotStart: at('2026-12-02T13:00:00.000Z'),
        bookings: [existing],
        excludeBookingId: 'booking-1',
      }),
    ).toBeNull();
  });
});
