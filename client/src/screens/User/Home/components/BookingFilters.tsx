import type { BookingStatusFilter } from '~/api/bookings/types';
import { Input } from '~/components/ui/input';
import { Select, type SelectItemOption } from '~/components/ui/select';

type BookingFiltersProps = {
  search: string;
  status: BookingStatusFilter;
  statusItems: SelectItemOption[];
  searchLabel: string;
  searchPlaceholder: string;
  statusLabel: string;
  onSearchChange: (value: string) => void;
  onStatusChange: (value: BookingStatusFilter) => void;
};

export function BookingFilters({
  search,
  status,
  statusItems,
  searchLabel,
  searchPlaceholder,
  statusLabel,
  onSearchChange,
  onStatusChange,
}: BookingFiltersProps) {
  return (
    <div className="flex flex-col gap-3 sm:flex-row">
      <Input
        value={search}
        onChange={(event) => onSearchChange(event.target.value)}
        placeholder={searchPlaceholder}
        aria-label={searchLabel}
      />
      <Select
        items={statusItems}
        value={status}
        onValueChange={(value) => onStatusChange(value as BookingStatusFilter)}
        aria-label={statusLabel}
        triggerClassName="sm:w-48"
      />
    </div>
  );
}
