import {
  columnFilteringFeature,
  createFilteredRowModel,
  createSortedRowModel,
  filterFn_equalsString,
  filterFn_includesString,
  globalFilteringFeature,
  rowSortingFeature,
  tableFeatures,
  useTable,
  type ColumnDef,
  type Row,
  type RowData,
} from '@tanstack/react-table';
import { useMemo, type ReactNode } from 'react';

const features = tableFeatures({
  columnFilteringFeature,
  globalFilteringFeature,
  rowSortingFeature,
  filteredRowModel: createFilteredRowModel(),
  sortedRowModel: createSortedRowModel(),
  filterFns: {
    includesString: filterFn_includesString,
    equalsString: filterFn_equalsString,
  },
});

const ORDER_COLUMN_ID = 'order';
const FILTER_COLUMN_ID = 'filter';

type DataListProps<T extends RowData> = {
  data: T[];
  isLoading: boolean;
  search: string;
  filter: string;
  getSearchValues: (row: T) => string[];
  getFilterValue: (row: T) => string;
  compare: (left: T, right: T) => number;
  getRowId: (row: T) => string;
  renderRow: (row: T, index: number) => ReactNode;
  listLabel: string;
  loading: ReactNode;
  empty: ReactNode;
  noResults: ReactNode;
};

export function DataList<T extends RowData>({
  data,
  isLoading,
  search,
  filter,
  getSearchValues,
  getFilterValue,
  compare,
  getRowId,
  renderRow,
  listLabel,
  loading,
  empty,
  noResults,
}: DataListProps<T>) {
  const columns = useMemo((): ColumnDef<typeof features, T>[] => {
    return [
      {
        id: 'search',
        accessorFn: (row) =>
          getSearchValues(row)
            .filter((value) => value.length > 0)
            .join(' '),
        enableSorting: false,
      },
      {
        id: FILTER_COLUMN_ID,
        accessorFn: (row) => getFilterValue(row),
        filterFn: 'equalsString' as const,
        enableGlobalFilter: false,
        enableSorting: false,
      },
      {
        id: ORDER_COLUMN_ID,
        accessorFn: () => '',
        enableGlobalFilter: false,
        sortFn: (left: Row<typeof features, T>, right: Row<typeof features, T>) =>
          compare(left.original, right.original),
      },
    ];
  }, [compare, getFilterValue, getSearchValues]);

  const table = useTable<typeof features, T>({
    features,
    columns,
    data,
    state: {
      globalFilter: search,
      columnFilters: filter ? [{ id: FILTER_COLUMN_ID, value: filter }] : [],
      sorting: [{ id: ORDER_COLUMN_ID, desc: false }],
    },
  });

  if (isLoading) {
    return loading;
  }

  if (data.length === 0) {
    return empty;
  }

  const rows = table.getRowModel().rows;

  if (rows.length === 0) {
    return noResults;
  }

  return (
    <ul aria-label={listLabel} className="space-y-2.5">
      {rows.map((row, index) => (
        <li key={getRowId(row.original)}>{renderRow(row.original, index)}</li>
      ))}
    </ul>
  );
}
