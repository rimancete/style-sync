import type { Booking, BookingStatus } from '~/api/bookings/types';
import { Button } from '~/components/ui/button';
import { cn } from '~/lib/utils';

import { formatBookingPrice, formatBookingSchedule } from '../booking-list';

const STATUS_BADGE_CLASS: Record<BookingStatus, string> = {
  PENDING: 'bg-primary/15 text-primary',
  CONFIRMED: 'bg-secondary/15 text-secondary',
  COMPLETED: 'bg-muted text-muted-foreground',
  CANCELLED: 'bg-destructive/15 text-destructive',
};

type BookingCardProps = {
  booking: Booking;
  highlighted: boolean;
  language: string;
  statusLabel: string;
  professionalLabel: string;
  cancelLabel: string;
  onCancel?: () => void;
};

export function BookingCard({
  booking,
  highlighted,
  language,
  statusLabel,
  professionalLabel,
  cancelLabel,
  onCancel,
}: BookingCardProps) {
  const schedule = formatBookingSchedule(booking.scheduledAt, booking.branchTimezone, language);
  const price = formatBookingPrice(booking.totalPrice, booking.currency, language);

  return (
    <article
      className={cn(
        'rounded-xl border p-3',
        highlighted ? 'border-primary/20 bg-primary/5' : 'border-border bg-card'
      )}
    >
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="text-xs font-medium">{booking.serviceName}</p>
          <p className="mt-1 text-[10px] text-muted-foreground">
            {booking.branchName} · {professionalLabel} · {schedule}
          </p>
        </div>
        <span
          className={cn(
            'shrink-0 whitespace-nowrap rounded-full px-2 py-1 text-[10px] font-semibold',
            STATUS_BADGE_CLASS[booking.status]
          )}
        >
          {statusLabel} · {price}
        </span>
      </div>
      {onCancel ? (
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="mt-2 border border-border transition duration-300 ease-out hover:scale-[1.03]"
          onClick={onCancel}
        >
          {cancelLabel}
        </Button>
      ) : null}
    </article>
  );
}
