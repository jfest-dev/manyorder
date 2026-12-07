import { useEffect, useState, type ReactNode } from 'react';
import { EmptyState } from './EmptyState';
import { ReorderableList } from './ReorderableList';

/** True on phone-width viewports. Guarded so it is safe when matchMedia is absent
 *  (jsdom / SSR), where it stays false (desktop) until an effect can measure. */
function usePhoneViewport(): boolean {
  const [phone, setPhone] = useState(false);
  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia('(max-width: 768px)');
    setPhone(mq.matches);
    const onChange = (e: MediaQueryListEvent) => setPhone(e.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);
  return phone;
}

export type TableAlign = 'left' | 'right' | 'center';

export interface TableColumn<T> {
  /** Stable key for the column. */
  key: string;
  /** Header cell content. Omit for a blank header (e.g. an actions column). */
  header?: ReactNode;
  /** Body cell content for a row. */
  cell: (row: T) => ReactNode;
  /** Body-cell text alignment (header follows unless headerAlign is set). */
  align?: TableAlign;
  headerAlign?: TableAlign;
  /** Fixed column width, e.g. '28px' or '20%'. */
  width?: string;
  /** Keep the cell on one line. */
  nowrap?: boolean;
}

export interface TableProps<T> {
  columns: TableColumn<T>[];
  rows: T[];
  getKey: (row: T) => string | number;
  /** Row click (the whole desktop row and phone card become clickable). */
  onRowClick?: (row: T) => void;
  /** Loading / error / empty, all shown inside the card. */
  loading?: boolean;
  loadingText?: string;
  error?: string | null;
  /** Empty-state content shown in the card when there are no rows. A string is
   *  wrapped in the shared EmptyState; a node is rendered as given. */
  empty?: ReactNode;
  /** Drag-to-reorder. Adds a grip as the first column; drag behaviour is the
   *  shared ReorderableList, unchanged. */
  reorderable?: boolean;
  onReorder?: (rows: T[]) => void;
  reorderDisabled?: boolean;
  /** Note shown ABOVE the card (small grey), e.g. "Drag to reorder…". Never
   *  rendered inside the card or the header. */
  reorderNote?: ReactNode;
  /** Phone layout: the existing per-row card body. Table supplies the shared Card
   *  shell (white, radius 16, border, shadow) and the 8px gap; the content stays
   *  as the screen draws it. When omitted, the columns are stacked as label/value
   *  pairs. `handle` is the drag grip (null when not reorderable). */
  renderCard?: (row: T, args: { handle: ReactNode | null }) => ReactNode;
  stickyHeader?: boolean;
  /** Omit the header row (for feed-like lists that have no column labels). */
  hideHeader?: boolean;
  className?: string;
  'aria-label'?: string;
}

/**
 * One table design for every list of rows (merchant and admin, draggable or not).
 * Desktop: a Card with no padding wrapping a <table> — header row 13/600 black on
 * #F5F5F5 with a line under it, body rows 13/400 black with 12px padding, 1px lines
 * between rows and none under the last, hover #F5F5F5. Phones: each row becomes a
 * Card in an 8px-gap list. Columns, content, click, sort/filter and data all come
 * from the caller; this owns appearance and structure only.
 */
export function Table<T>({
  columns, rows, getKey, onRowClick,
  loading, loadingText = 'Loading…', error, empty,
  reorderable, onReorder, reorderDisabled, reorderNote,
  renderCard, stickyHeader, hideHeader, className, ...rest
}: TableProps<T>) {
  const ariaLabel = rest['aria-label'];
  const showGrip = !!reorderable;
  const phoneView = usePhoneViewport();

  const stateMessage = (node: ReactNode, tone?: 'error') => (
    <div style={{ padding: '48px 24px', textAlign: 'center', color: tone === 'error' ? 'var(--error-color)' : 'var(--text-muted)' }}>
      {node}
    </div>
  );

  const emptyNode = typeof empty === 'string' || empty == null
    ? <EmptyState text={(empty as string) ?? 'Nothing here yet.'} icon={<></>} />
    : empty;

  // ---- Desktop <tr> for a row ----
  const headerCell = (c: TableColumn<T>) => (
    <th
      key={c.key}
      style={{ width: c.width, textAlign: c.headerAlign ?? c.align ?? 'left' }}
    >
      {c.header}
    </th>
  );
  const bodyCells = (row: T) => columns.map((c) => (
    <td
      key={c.key}
      style={{ textAlign: c.align ?? 'left', whiteSpace: c.nowrap ? 'nowrap' : undefined }}
    >
      {c.cell(row)}
    </td>
  ));
  const rowStyle = (dragging: boolean): React.CSSProperties => ({
    opacity: dragging ? 0.6 : 1,
    cursor: onRowClick ? 'pointer' : undefined,
  });

  // ---- Phone card for a row ----
  const phoneCard = (row: T, handle: ReactNode | null) => {
    const body = renderCard
      ? renderCard(row, { handle })
      : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
          {showGrip && handle && <div>{handle}</div>}
          {columns.map((c) => (
            <div key={c.key} style={{ display: 'flex', justifyContent: 'space-between', gap: '12px', fontSize: '13px' }}>
              {c.header != null && <span style={{ color: 'var(--text-muted)' }}>{c.header}</span>}
              <span style={{ minWidth: 0, textAlign: 'right', color: 'var(--text-primary)' }}>{c.cell(row)}</span>
            </div>
          ))}
        </div>
      );
    return body;
  };

  const desktop = (
    <div className="mo-table-desktop" style={{ overflowX: 'auto' }}>
      <table className={`mo-table${stickyHeader ? ' mo-table-sticky' : ''}`} aria-label={ariaLabel}>
        {!hideHeader && (
          <thead>
            <tr>
              {showGrip && <th className="mo-table-grip-col" aria-hidden />}
              {columns.map(headerCell)}
            </tr>
          </thead>
        )}
        <tbody>
          {reorderable ? (
            <ReorderableList
              items={rows}
              getKey={getKey}
              disabled={reorderDisabled}
              onReorder={(r) => onReorder?.(r)}
              renderRow={(row, { handle, setNodeRef, dragging }) => (
                <tr
                  ref={setNodeRef as (el: HTMLTableRowElement | null) => void}
                  style={rowStyle(dragging)}
                  onClick={onRowClick ? () => onRowClick(row) : undefined}
                >
                  <td className="mo-table-grip">{handle}</td>
                  {bodyCells(row)}
                </tr>
              )}
            />
          ) : (
            rows.map((row) => (
              <tr
                key={getKey(row)}
                style={rowStyle(false)}
                onClick={onRowClick ? () => onRowClick(row) : undefined}
              >
                {bodyCells(row)}
              </tr>
            ))
          )}
        </tbody>
      </table>
    </div>
  );

  const phone = (
    <div className="mo-table-phone">
      {reorderable ? (
        <ReorderableList
          items={rows}
          getKey={getKey}
          disabled={reorderDisabled}
          onReorder={(r) => onReorder?.(r)}
          renderRow={(row, { handle, setNodeRef, dragging }) => (
            <div
              ref={setNodeRef as (el: HTMLDivElement | null) => void}
              className="mo-table-card-row"
              style={{ opacity: dragging ? 0.6 : 1, cursor: onRowClick ? 'pointer' : undefined }}
              onClick={onRowClick ? () => onRowClick(row) : undefined}
            >
              {phoneCard(row, handle)}
            </div>
          )}
        />
      ) : (
        rows.map((row) => (
          <div
            key={getKey(row)}
            className="mo-table-card-row"
            style={{ cursor: onRowClick ? 'pointer' : undefined }}
            onClick={onRowClick ? () => onRowClick(row) : undefined}
          >
            {phoneCard(row, null)}
          </div>
        ))
      )}
    </div>
  );

  return (
    <div className={`mo-table-block${className ? ` ${className}` : ''}`}>
      {reorderNote != null && rows.length > 0 && !loading && !error && (
        <p className="mo-table-note">{reorderNote}</p>
      )}
      <div className="mo-table-card">
        {loading
          ? stateMessage(loadingText)
          : error
            ? stateMessage(error, 'error')
            : rows.length === 0
              ? emptyNode
              : (phoneView ? phone : desktop)}
      </div>
    </div>
  );
}
