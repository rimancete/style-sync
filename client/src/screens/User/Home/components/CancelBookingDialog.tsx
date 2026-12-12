import type { Booking } from '~/api/bookings/types';
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '~/components/ui/alert-dialog';
import { Button } from '~/components/ui/button';

type CancelBookingDialogProps = {
  booking: Booking | null;
  errorMessage: string | null;
  isPending: boolean;
  title: string;
  description: string;
  confirmLabel: string;
  dismissLabel: string;
  onOpenChange: (open: boolean) => void;
  onConfirm: () => void;
};

export function CancelBookingDialog({
  booking,
  errorMessage,
  isPending,
  title,
  description,
  confirmLabel,
  dismissLabel,
  onOpenChange,
  onConfirm,
}: CancelBookingDialogProps) {
  return (
    <AlertDialog open={booking !== null} onOpenChange={onOpenChange}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{title}</AlertDialogTitle>
          <AlertDialogDescription>{description}</AlertDialogDescription>
        </AlertDialogHeader>
        {errorMessage ? (
          <p role="alert" className="text-sm text-destructive">
            {errorMessage}
          </p>
        ) : null}
        <AlertDialogFooter>
          <AlertDialogCancel disabled={isPending}>{dismissLabel}</AlertDialogCancel>
          <Button type="button" variant="destructive" disabled={isPending} onClick={onConfirm}>
            {confirmLabel}
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
