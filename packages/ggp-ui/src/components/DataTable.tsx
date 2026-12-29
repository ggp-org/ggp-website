import type { ReactNode } from 'react';
import { useId, useMemo, useState } from 'react';

export type DataTableSortDirection = 'asc' | 'desc';

export interface DataTableSortState {
  key: string;
  direction: DataTableSortDirection;
}

export interface DataTableColumn<T> {
  key: string;
  header: string;
  /** Optional custom visual label for the column header cell (falls back to header). */
  headerLabel?: ReactNode;
  render: (row: T) => ReactNode;
  /** When true, column renders as a sticky row header (<th scope="row">). */
  isRowHeader?: boolean;
  /** Optional value extractor enabling column sorting. */
  sortValue?: (row: T) => string | number | boolean | null | undefined;
  /** Hint for value comparison; defaults to numeric when both values are number/boolean, else text. */
  sortType?: 'text' | 'number';
  /** Initial direction when the user clicks an unsorted column header. Defaults to 'asc'. */
  defaultSortDirection?: DataTableSortDirection;
  /** Column alignment ('end' uses tabular numerals and right alignment). */
  align?: 'start' | 'end';
}

export interface DataTableProps<T> {
  caption: string;
  columns: DataTableColumn<T>[];
  rows: T[];
  rowKey: (row: T) => string;
  emptyMessage?: string;
  /** Initial sort column and direction for sortable tables. */
  defaultSort?: DataTableSortState;
  /** Optional controlled sort state; when provided, DataTable delegates sorting state to parent. */
  sortState?: DataTableSortState | null;
  /** Optional callback fired whenever the user changes column or mobile sort state. */
  onSortChange?: (sort: DataTableSortState) => void;
  /** Optional primary comparator run before the active column sort (e.g. pinning active rows first). */
  priorityComparator?: (a: T, b: T, sort: DataTableSortState | null) => number;
  /** Optional fallback comparator used when priority and active column comparisons tie. */
  tieBreakComparator?: (a: T, b: T) => number;
  /** When true and rows is empty, renders subtle skeleton placeholder rows instead of emptyMessage. */
  loading?: boolean;
}

const TEXT_COLLATOR = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });

function isMissingValue(value: unknown): value is null | undefined | '' {
  return value == null || value === '' || (typeof value === 'number' && Number.isNaN(value));
}

function compareValues(
  aVal: string | number | boolean | null | undefined,
  bVal: string | number | boolean | null | undefined,
  sortType: 'text' | 'number' | undefined,
  direction: DataTableSortDirection
): number {
  const aMissing = isMissingValue(aVal);
  const bMissing = isMissingValue(bVal);
  if (aMissing && bMissing) return 0;
  if (aMissing) return 1;
  if (bMissing) return -1;

  let cmp: number;
  if (
    sortType === 'number' ||
    ((typeof aVal === 'number' || typeof aVal === 'boolean') &&
      (typeof bVal === 'number' || typeof bVal === 'boolean'))
  ) {
    cmp = Number(aVal) - Number(bVal);
  } else {
    cmp = TEXT_COLLATOR.compare(String(aVal), String(bVal));
  }

  return direction === 'desc' ? -cmp : cmp;
}

export function DataTable<T>({
  caption,
  columns,
  rows,
  rowKey,
  emptyMessage = 'No records available.',
  defaultSort,
  sortState: controlledSortState,
  onSortChange,
  priorityComparator,
  tieBreakComparator,
  loading = false
}: DataTableProps<T>) {
  const captionId = useId();
  const mobileSortId = useId();
  const [internalSortState, setInternalSortState] = useState<DataTableSortState | null>(defaultSort ?? null);
  const sortState = controlledSortState !== undefined ? controlledSortState : internalSortState;
  const [announcement, setAnnouncement] = useState<string>('');

  const applySortState = (next: DataTableSortState) => {
    if (controlledSortState === undefined) {
      setInternalSortState(next);
    }
    onSortChange?.(next);
  };

  const sortableColumns = useMemo(
    () => columns.filter((col) => typeof col.sortValue === 'function'),
    [columns]
  );

  const activeSortColumn = useMemo(
    () => (sortState ? sortableColumns.find((c) => c.key === sortState.key) ?? null : null),
    [sortState, sortableColumns]
  );

  const announceSort = (columnHeader: string, direction: DataTableSortDirection) => {
    const dirLabel = direction === 'asc' ? 'ascending' : 'descending';
    const rowWord = rows.length === 1 ? 'row' : 'rows';
    setAnnouncement(`Sorted by ${columnHeader}, ${dirLabel}, ${rows.length} ${rowWord}`);
  };

  const handleToggleColumn = (col: DataTableColumn<T>) => {
    const nextDirection: DataTableSortDirection =
      sortState?.key === col.key
        ? sortState.direction === 'asc'
          ? 'desc'
          : 'asc'
        : col.defaultSortDirection ?? 'asc';
    applySortState({ key: col.key, direction: nextDirection });
    announceSort(col.header, nextDirection);
  };

  const handleMobileSortChange = (nextKey: string) => {
    const col = sortableColumns.find((c) => c.key === nextKey);
    if (!col) return;
    const nextDirection: DataTableSortDirection = col.defaultSortDirection ?? 'asc';
    applySortState({ key: col.key, direction: nextDirection });
    announceSort(col.header, nextDirection);
  };

  const handleMobileDirectionToggle = () => {
    if (!activeSortColumn || !sortState) return;
    const nextDirection: DataTableSortDirection = sortState.direction === 'asc' ? 'desc' : 'asc';
    applySortState({ key: activeSortColumn.key, direction: nextDirection });
    announceSort(activeSortColumn.header, nextDirection);
  };

  const sortedRows = useMemo(() => {
    if (!activeSortColumn?.sortValue && !priorityComparator && !tieBreakComparator) {
      return rows;
    }
    const copy = [...rows];
    copy.sort((a, b) => {
      if (priorityComparator) {
        const pCmp = priorityComparator(a, b, sortState);
        if (pCmp !== 0) return pCmp;
      }
      if (activeSortColumn?.sortValue && sortState) {
        const vCmp = compareValues(
          activeSortColumn.sortValue(a),
          activeSortColumn.sortValue(b),
          activeSortColumn.sortType,
          sortState.direction
        );
        if (vCmp !== 0) return vCmp;
      }
      if (tieBreakComparator) {
        return tieBreakComparator(a, b);
      }
      return 0;
    });
    return copy;
  }, [rows, activeSortColumn, sortState, priorityComparator, tieBreakComparator]);

  return (
    <>
      <div
        tabIndex={0}
        role="region"
        aria-labelledby={captionId}
        className="ggp-table-wrapper"
      >
        {sortableColumns.length > 0 && (
          <div className="ggp-table-mobile-sort">
            <label htmlFor={mobileSortId}>Sort by</label>
            <select
              id={mobileSortId}
              className="ggp-table-mobile-select"
              value={sortState?.key ?? ''}
              onChange={(e) => handleMobileSortChange(e.target.value)}
            >
              {!activeSortColumn && (
                <option value="" disabled>
                  Select column…
                </option>
              )}
              {sortableColumns.map((col) => (
                <option key={col.key} value={col.key}>
                  {col.header}
                </option>
              ))}
            </select>
            {activeSortColumn && sortState && (
              <button
                type="button"
                className="ggp-table-mobile-dir"
                onClick={handleMobileDirectionToggle}
                aria-label={`Sort direction for ${activeSortColumn.header}: ${sortState.direction === 'asc' ? 'ascending' : 'descending'}. Toggle sort direction.`}
              >
                {sortState.direction === 'asc' ? '↑ Asc' : '↓ Desc'}
              </button>
            )}
          </div>
        )}
        <table className="ggp-table">
          <caption id={captionId}>{caption}</caption>
          <thead>
            <tr>
              {columns.map((col) => {
                const isSortable = typeof col.sortValue === 'function';
                const isSorted = isSortable && sortState?.key === col.key;
                const ariaSort = isSorted
                  ? sortState.direction === 'asc'
                    ? 'ascending'
                    : 'descending'
                  : undefined;
                return (
                  <th
                    key={col.key}
                    scope="col"
                    aria-sort={ariaSort}
                    className={col.align === 'end' ? 'ggp-cell-num' : undefined}
                  >
                    {isSortable ? (
                      <button
                        type="button"
                        className="ggp-sort-btn"
                        onClick={() => handleToggleColumn(col)}
                      >
                        <span>{col.headerLabel ?? col.header}</span>
                        <svg
                          className="ggp-sort-icon"
                          viewBox="0 0 12 12"
                          width="12"
                          height="12"
                          aria-hidden="true"
                          focusable="false"
                        >
                          <path className="ggp-sort-up" d="M6 1.5L9.5 5H2.5L6 1.5Z" />
                          <path className="ggp-sort-down" d="M6 10.5L2.5 7H9.5L6 10.5Z" />
                        </svg>
                      </button>
                    ) : (
                      col.headerLabel ?? col.header
                    )}
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {loading && sortedRows.length === 0 ? (
              Array.from({ length: 3 }, (_, idx) => (
                <tr key={`skeleton-${idx}`} aria-hidden="true">
                  {columns.map((col) => (
                    <td key={col.key} data-label={col.header}>
                      <span className="ggp-skeleton ggp-skeleton-cell" />
                    </td>
                  ))}
                </tr>
              ))
            ) : sortedRows.length === 0 ? (
              <tr>
                <td colSpan={columns.length} data-label="Notice">
                  {emptyMessage}
                </td>
              </tr>
            ) : (
              sortedRows.map((row) => (
                <tr key={rowKey(row)}>
                  {columns.map((col) =>
                    col.isRowHeader ? (
                      <th key={col.key} scope="row">
                        {col.render(row)}
                      </th>
                    ) : (
                      <td
                        key={col.key}
                        data-label={col.header}
                        className={col.align === 'end' ? 'ggp-cell-num' : undefined}
                      >
                        {col.render(row)}
                      </td>
                    )
                  )}
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
      <div className="ggp-sr-only" role="status" aria-live="polite">
        {announcement}
      </div>
    </>
  );
}
