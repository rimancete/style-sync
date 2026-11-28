export const BRANCH_CLOSED_MESSAGE = 'Branch is closed at the requested time';

export const PROFESSIONAL_UNAVAILABLE_MESSAGE =
  'Professional is not available at the requested time';

const MINUTES_PER_HOUR = 60;
const MS_PER_MINUTE = 60_000;

export type ClockSchedule = {
  startTime: string;
  endTime: string;
  isClosed: boolean;
  breakStartTime?: string | null;
  breakEndTime?: string | null;
};

export type SlotBooking = {
  id?: string;
  professionalId: string | null;
  scheduledAt: Date;
  durationMinutes: number;
};

export type SlotRejection =
  | 'branch_closed'
  | 'outside_branch_hours'
  | 'professional_unavailable'
  | 'conflict';

export function clockToMinutes(time: string): number {
  const [hours, minutes] = time.split(':').map(Number);
  return hours * MINUTES_PER_HOUR + minutes;
}

/** Half-open overlap: touching at an endpoint is not a conflict. */
export function intervalsOverlap(
  startA: number,
  endA: number,
  startB: number,
  endB: number,
): boolean {
  return startA < endB && endA > startB;
}

/**
 * Single schedule decision for slot generation and booking writes.
 * `startMinutes` is minutes from midnight in the branch timezone.
 */
export function evaluateSlot(input: {
  branchSchedule: ClockSchedule | null;
  professionalSchedule: ClockSchedule | null;
  startMinutes: number;
  durationMinutes: number;
  slotStart: Date;
  professionalId: string;
  bookings: SlotBooking[];
  excludeBookingId?: string;
}): SlotRejection | null {
  const { branchSchedule, startMinutes, durationMinutes } = input;
  const endMinutes = startMinutes + durationMinutes;

  if (!branchSchedule || branchSchedule.isClosed) {
    return 'branch_closed';
  }

  const branchStart = clockToMinutes(branchSchedule.startTime);
  const branchEnd = clockToMinutes(branchSchedule.endTime);
  if (startMinutes < branchStart || endMinutes > branchEnd) {
    return 'outside_branch_hours';
  }

  const professionalSchedule = input.professionalSchedule;
  if (!professionalSchedule || professionalSchedule.isClosed) {
    return 'professional_unavailable';
  }

  const professionalStart = clockToMinutes(professionalSchedule.startTime);
  const professionalEnd = clockToMinutes(professionalSchedule.endTime);
  if (startMinutes < professionalStart || endMinutes > professionalEnd) {
    return 'professional_unavailable';
  }

  if (
    professionalSchedule.breakStartTime &&
    professionalSchedule.breakEndTime
  ) {
    const breakStart = clockToMinutes(professionalSchedule.breakStartTime);
    const breakEnd = clockToMinutes(professionalSchedule.breakEndTime);
    if (intervalsOverlap(startMinutes, endMinutes, breakStart, breakEnd)) {
      return 'professional_unavailable';
    }
  }

  const slotStartMs = input.slotStart.getTime();
  const slotEndMs = slotStartMs + durationMinutes * MS_PER_MINUTE;

  for (const booking of input.bookings) {
    if (booking.professionalId !== input.professionalId) {
      continue;
    }
    if (input.excludeBookingId && booking.id === input.excludeBookingId) {
      continue;
    }

    const bookingStartMs = booking.scheduledAt.getTime();
    const bookingEndMs =
      bookingStartMs + booking.durationMinutes * MS_PER_MINUTE;
    if (
      intervalsOverlap(slotStartMs, slotEndMs, bookingStartMs, bookingEndMs)
    ) {
      return 'conflict';
    }
  }

  return null;
}
