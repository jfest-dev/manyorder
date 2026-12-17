import { Button } from './Button';

/**
 * The list footer shared by the paged screens (Customers, Orders): a "Total N <noun>" line on
 * the left and, only when there is more than one page, Prev / "Page X of Y" / Next on the right.
 *
 * It is presentation only: the page lives in the caller's own state (component state on Customers,
 * the page address on Orders), so the caller passes the current page and is told the new one. It
 * never owns scroll or loading; the caller keeps the old rows on screen while the next page loads,
 * so paging never jumps the scroll position or blanks the list.
 */
export function Pager({ total, noun, page, totalPages, onPageChange }: {
  total: number;
  /** Singular noun for the total line, for example "customer" or "order"; an "s" is added when total is not 1. */
  noun: string;
  page: number;
  totalPages: number;
  onPageChange: (page: number) => void;
}) {
  return (
    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '12px', marginTop: '16px', flexWrap: 'wrap' }}>
      <span className="text-small" style={{ color: 'var(--text-secondary)' }}>
        Total {total} {noun}{total === 1 ? '' : 's'}
      </span>
      {totalPages > 1 && (
        <div style={{ display: 'inline-flex', alignItems: 'center', gap: '10px' }}>
          <Button variant="secondary" onClick={() => onPageChange(Math.max(1, page - 1))} disabled={page <= 1}>Prev</Button>
          <span className="text-small" style={{ color: 'var(--text-secondary)', whiteSpace: 'nowrap' }}>Page {page} of {totalPages}</span>
          <Button variant="secondary" onClick={() => onPageChange(Math.min(totalPages, page + 1))} disabled={page >= totalPages}>Next</Button>
        </div>
      )}
    </div>
  );
}
