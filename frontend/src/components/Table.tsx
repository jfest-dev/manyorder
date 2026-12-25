import { Fragment, useEffect, useState, type CSSProperties, type ReactNode } from 'react';
import { ChevronDown } from 'lucide-react';
import { EmptyState } from './EmptyState';
import { ReorderableList } from './ReorderableList';
import { SkeletonBlock, useSkeletonDelay } from './Skeleton';

/** True when the viewport matches `query` (the phone breakpoint). Guarded so it is
 *  safe when matchMedia is absent (jsdom / SSR), where it stays false (desktop). */
function usePhoneViewport(query: string): boolean {
  const [phone, setPhone] = useState(false);
  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia(query);
    setPhone(mq.matches);
    const onChange = (e: MediaQueryListEvent) => setPhone(e.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, [query]);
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
  /** Row click (the whole desktop row and phone card become clickable). Ignored
   *  when the table is expandable (clicking a row toggles its detail instead). */
  onRowClick?: (row: T) => void;
  /** Extra per-row style, e.g. a dimmed row while it is busy. */
  rowStyle?: (row: T) => CSSProperties;
  /** Loading / error / empty, all shown inside the card. While loading with no rows
   *  yet, a shaped skeleton stands in (5 rows on desktop, 5 cards on phones) after a
   *  short delay; a refresh with rows already present keeps the rows and shows none. */
  loading?: boolean;
  error?: string | null;
  /** Phone-only: a card-shaped skeleton body for one loading card. When omitted the
   *  generic card skeleton (a few grey lines) is used. Desktop always uses the row
   *  skeleton built from the columns. */
  renderCardSkeleton?: () => ReactNode;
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
  /** Expandable rows: a trailing chevron, clicking a row toggles a detail panel
   *  rendered under it (full width on desktop, inside the card on phones). */
  expandable?: boolean;
  isRowExpanded?: (row: T) => boolean;
  onToggleRow?: (row: T) => void;
  renderDetail?: (row: T) => ReactNode;
  /** Phone layout: the existing per-row card body. Table supplies the shared Card
   *  shell (white, radius 16, border, shadow) and the 8px gap; the content stays
   *  as the screen draws it. When omitted, the columns are stacked as label/value
   *  pairs. `handle` is the drag grip (null when not reorderable). */
  renderCard?: (row: T, args: { handle: ReactNode | null }) => ReactNode;
  stickyHeader?: boolean;
  /** Omit the header row (for feed-like lists that have no column labels). */
  hideHeader?: boolean;
  /** Embedded inside a Panel/card: drop the outer card border, radius and shadow
   *  (and the 24px-above spacing) so the table sits flush in its container. The
   *  header fill, row padding, lines and hover are unchanged. */
  embedded?: boolean;
  /** The phone breakpoint. Defaults to 768px; a wide table (e.g. Orders) may pass
   *  a larger one so it becomes cards earlier, matching its old behaviour. */
  phoneQuery?: string;
  className?: string;
  'aria-label'?: string;
}

/**
 * One table design for every list of rows (merchant and admin, draggable or not).
 * Desktop: a Card with no padding wrapping a <table>, header row 14/600 black on
 * white with a 1px #DDDDDD line under it, body rows 13/400 black with 14px 16px
 * padding (roomy ~46px rows), 1px lines between rows and none under the last, hover
 * #F5F5F5. Phones: each row becomes a Card in an 8px-gap list, body text 13px.
 * Columns, content, click, sort/filter and data all come from the caller; this owns
 * appearance and structure only.
 */
export function Table<T>({
  columns, rows, getKey, onRowClick, rowStyle,
  loading, error, empty, renderCardSkeleton,
  reorderable, onReorder, reorderDisabled, reorderNote,
  expandable, isRowExpanded, onToggleRow, renderDetail,
  renderCard, stickyHeader, hideHeader, embedded, phoneQuery, className, ...rest
}: TableProps<T>) {
  const ariaLabel = rest['aria-label'];
  const showGrip = !!reorderable;
  const phoneView = usePhoneViewport(phoneQuery ?? '(max-width: 768px)');

  // First load only: there is nothing to show yet. A refresh with rows already on
  // screen keeps them (we fall through to the rows), and an error never shows the
  // skeleton. useSkeletonDelay holds the grey blocks back for the first 300ms.
  const firstLoad = !!loading && rows.length === 0 && !error;
  const showSkeleton = useSkeletonDelay(firstLoad);

  // Columns the body spans: the data columns plus the grip and chevron columns.
  const colSpan = columns.length + (showGrip ? 1 : 0) + (expandable ? 1 : 0);

  const stateMessage = (node: ReactNode, tone?: 'error') => (
    <div style={{ padding: '48px 24px', textAlign: 'center', color: tone === 'error' ? 'var(--error-color)' : 'var(--text-muted)' }}>
      {node}
    </div>
  );

  // Inside a panel (an embedded table), the empty state is the compact single line so it
  // does not open a tall gap; a full-card table keeps the generous centred empty state.
  const emptyNode = typeof empty === 'string' || empty == null
    ? <EmptyState text={(empty as string) ?? 'Nothing here yet.'} icon={<></>} compact={embedded} />
    : empty;

  const chevron = (expanded: boolean) => (
    <ChevronDown
      size={16}
      aria-hidden
      style={{ color: 'var(--text-muted)', transform: expanded ? 'rotate(180deg)' : 'rotate(0deg)', transition: 'transform 0.2s ease' }}
    />
  );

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
  const baseRowStyle = (dragging: boolean, row: T): CSSProperties => ({
    opacity: dragging ? 0.6 : 1,
    cursor: expandable || onRowClick ? 'pointer' : undefined,
    ...(rowStyle ? rowStyle(row) : null),
  });
  const rowClick = (row: T) =>
    expandable ? () => onToggleRow?.(row) : onRowClick ? () => onRowClick(row) : undefined;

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
              {expandable && <th className="mo-table-chevron-col" aria-hidden />}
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
                  style={baseRowStyle(dragging, row)}
                  onClick={rowClick(row)}
                >
                  <td className="mo-table-grip">{handle}</td>
                  {bodyCells(row)}
                </tr>
              )}
            />
          ) : (
            rows.map((row) => {
              const expanded = !!(expandable && isRowExpanded?.(row));
              return (
                <Fragment key={getKey(row)}>
                  <tr
                    className={expanded ? 'mo-table-row-expanded' : undefined}
                    style={baseRowStyle(false, row)}
                    onClick={rowClick(row)}
                  >
                    {bodyCells(row)}
                    {expandable && <td className="mo-table-chevron">{chevron(expanded)}</td>}
                  </tr>
                  {expanded && renderDetail && (
                    <tr className="mo-table-detail-row">
                      {/* The detail sits outside the row's click target: a control inside it
                          (a status or payment button) must act only on itself and never
                          toggle the row shut. */}
                      <td className="mo-table-detail-cell" colSpan={colSpan} onClick={(e) => e.stopPropagation()}>{renderDetail(row)}</td>
                    </tr>
                  )}
                </Fragment>
              );
            })
          )}
        </tbody>
      </table>
    </div>
  );

  const phoneCardRow = (row: T, handle: ReactNode | null, extra?: CSSProperties) => {
    const expanded = !!(expandable && isRowExpanded?.(row));
    return (
      <div
        className="mo-table-card-row"
        style={{ cursor: expandable || onRowClick ? 'pointer' : undefined, ...(rowStyle ? rowStyle(row) : null), ...extra }}
        onClick={rowClick(row)}
      >
        {expandable ? (
          <div className="mo-table-card-expandable">
            <div className="mo-table-card-main">{phoneCard(row, handle)}</div>
            <span className="mo-table-card-chevron">{chevron(expanded)}</span>
          </div>
        ) : phoneCard(row, handle)}
        {/* The detail is drawn inside the clickable card, so stop its clicks here: a
            control inside it must act only on itself, never collapse the card. */}
        {expanded && renderDetail && <div className="mo-table-card-detail" onClick={(e) => e.stopPropagation()}>{renderDetail(row)}</div>}
      </div>
    );
  };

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
        rows.map((row) => <Fragment key={getKey(row)}>{phoneCardRow(row, null)}</Fragment>)
      )}
    </div>
  );

  // ---- Loading skeleton (same shape as the real content) ----
  // Desktop: 5 rows, one grey block per cell, under the real header so the column
  // widths line up and nothing shifts when the data arrives.
  const skelWidth = (i: number) => ['60%', '45%', '70%', '50%', '55%', '40%'][i % 6];
  const skeletonDesktop = (
    <div className="mo-table-desktop" style={{ overflowX: 'auto' }}>
      <table className="mo-table" aria-hidden="true">
        {!hideHeader && (
          <thead>
            <tr>
              {showGrip && <th className="mo-table-grip-col" aria-hidden />}
              {columns.map(headerCell)}
              {expandable && <th className="mo-table-chevron-col" aria-hidden />}
            </tr>
          </thead>
        )}
        <tbody>
          {Array.from({ length: 5 }).map((_, r) => (
            <tr key={r}>
              {showGrip && <td className="mo-table-grip"><SkeletonBlock width={16} height={16} /></td>}
              {columns.map((c, ci) => (
                <td key={c.key} style={{ textAlign: c.align ?? 'left' }}>
                  <SkeletonBlock width={skelWidth(ci)} height={14} />
                </td>
              ))}
              {expandable && <td className="mo-table-chevron"><SkeletonBlock width={16} height={16} /></td>}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
  // Phones: 5 cards. Orders passes its own order-shaped card; everything else gets a
  // few generic grey lines. Radius 12 and 16px padding come from .mo-table-card-row.
  const genericCardSkeleton = (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: '8px' }}>
        <SkeletonBlock width="45%" height={16} />
        <SkeletonBlock width={56} height={16} />
      </div>
      <SkeletonBlock width="70%" height={14} />
      <SkeletonBlock width="55%" height={14} />
    </div>
  );
  const skeletonPhone = (
    <div className="mo-table-phone">
      {Array.from({ length: 5 }).map((_, i) => (
        <div key={i} className="mo-table-card-row">
          {renderCardSkeleton ? renderCardSkeleton() : genericCardSkeleton}
        </div>
      ))}
    </div>
  );

  const cardClass = `mo-table-card${embedded ? ' mo-table-card-embedded' : ''}${phoneView ? ' mo-table-card-bare' : ''}`;
  const blockClass = embedded ? 'mo-table-block-embedded' : 'mo-table-block';

  const body = error
    ? stateMessage(error, 'error')
    : rows.length > 0
      // Rows on screen win, even mid-refresh, so a reload never blanks to a skeleton.
      ? (phoneView ? phone : desktop)
      : firstLoad
        // Nothing yet: hold 300ms, then the shaped skeleton (blank space before that).
        ? (showSkeleton ? (phoneView ? skeletonPhone : skeletonDesktop) : null)
        : emptyNode;

  return (
    <div className={`${blockClass}${className ? ` ${className}` : ''}`}>
      {reorderNote != null && rows.length > 0 && !loading && !error && (
        <p className="mo-table-note">{reorderNote}</p>
      )}
      <div className={cardClass} aria-busy={firstLoad || undefined}>
        {body}
      </div>
    </div>
  );
}
