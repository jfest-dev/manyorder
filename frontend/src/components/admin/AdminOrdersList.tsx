import { useEffect, useRef, useState } from 'react';
import { ChevronDown, X } from 'lucide-react';
import { adminApi, AdminOrdersPage, AdminDashboardRange, ApiError, OrderStatus } from '../../lib/api';
import { formatMoney } from '../../lib/currency';
import { formatDateTimeCompact } from '../../lib/adminDatetime';
import { useMediaQuery } from '../../hooks/useMediaQuery';
import { STATUS_LABEL, toggle } from '../../lib/ordersFilters';
import { FilterGroup } from '../orders/FilterControls';
import { Button } from '../Button';
import { Table, type TableColumn } from '../Table';
import { SearchField } from '../SearchField';
import { adminText } from './adminTokens';
import { ADMIN_STRINGS as S } from './adminStrings';

const PAGE_SIZE = 25;
const DEBOUNCE_MS = 300;

/** The order statuses offered in the status filter, newest-to-oldest in the lifecycle. */
const STATUS_OPTIONS: OrderStatus[] = ['PENDING', 'CONFIRMED', 'PREPARING', 'READY', 'OUT_FOR_DELIVERY', 'DELIVERED', 'COMPLETED', 'CANCELLED'];

function titleCase(s: string): string {
  return s.split('_').map((w) => w.charAt(0) + w.slice(1).toLowerCase()).join(' ');
}

/** The admin Orders status filter: a styled button that opens a menu of checkable status
 *  options with per-status counts, matching the look of the merchant Orders filter panel
 *  (both use the shared FilterGroup). A small anchored menu on desktop, a bottom sheet on
 *  phones. Several statuses can be selected at once; none selected means any status. */
function StatusFilter({ selected, counts, onChange, isMobile }: {
  selected: string[]; counts: Record<string, number>; onChange: (next: string[]) => void; isMobile: boolean;
}) {
  const [open, setOpen] = useState(false);
  const count = selected.length;
  const options = STATUS_OPTIONS.map((s) => ({
    key: s, label: STATUS_LABEL[s], count: counts[s] ?? 0,
    active: selected.includes(s), onToggle: () => onChange(toggle(selected, s)),
  }));

  const body = (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <FilterGroup title="ORDER STATUS" options={options} />
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
        <button type="button" onClick={() => onChange([])} className="text-small"
          style={{ background: 'none', border: 'none', color: 'var(--primary-solid)', cursor: 'pointer', fontWeight: 600, padding: 0 }}>Clear</button>
        <Button variant="primary" onClick={() => setOpen(false)}>Done</Button>
      </div>
    </div>
  );

  return (
    <div style={{ position: 'relative' }}>
      <button type="button" onClick={() => setOpen((v) => !v)} aria-expanded={open} aria-haspopup="true"
        aria-label={`${S.ordersList.statusLabel}${count > 0 ? `, ${count} selected` : ''}`} className="text-small"
        style={{
          display: 'inline-flex', alignItems: 'center', gap: 8, padding: '8px 12px', borderRadius: 'var(--radius-field)',
          cursor: 'pointer', fontWeight: 600, background: 'var(--bg-card)', color: 'var(--text-primary)',
          border: count > 0 ? '1px solid var(--primary-solid)' : '1px solid var(--border-strong)',
        }}>
        {S.ordersList.statusLabel}
        {count > 0 && (
          <span style={{ background: 'var(--primary-solid)', color: 'var(--text-on-dark)', borderRadius: 999, fontSize: 11, fontWeight: 700, padding: '1px 7px', lineHeight: 1.6 }}>{count}</span>
        )}
        <ChevronDown size={15} style={{ transform: open ? 'rotate(180deg)' : 'none', transition: 'transform 0.2s ease' }} />
      </button>

      {open && (isMobile ? (
        <div role="dialog" aria-modal="true" aria-label={S.ordersList.statusLabel} onClick={() => setOpen(false)}
          style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.45)', zIndex: 1200, display: 'flex', alignItems: 'flex-end' }}>
          <div onClick={(e) => e.stopPropagation()}
            style={{ width: '100%', maxHeight: '85vh', overflowY: 'auto', background: 'var(--bg-card)',
              borderTopLeftRadius: 'var(--radius-medium)', borderTopRightRadius: 'var(--radius-medium)', padding: '16px 16px 20px', boxShadow: 'var(--shadow-overlay)' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 16 }}>
              <h3 style={{ ...adminText.heading, margin: 0 }}>{S.ordersList.statusLabel}</h3>
              <button type="button" onClick={() => setOpen(false)} aria-label="Close status filter"
                style={{ display: 'inline-flex', width: 36, height: 36, alignItems: 'center', justifyContent: 'center', border: 'none', background: 'var(--bg-card-subtle)', borderRadius: 999, cursor: 'pointer', color: 'var(--text-secondary)' }}>
                <X size={18} />
              </button>
            </div>
            {body}
          </div>
        </div>
      ) : (
        <>
          <div onClick={() => setOpen(false)} style={{ position: 'fixed', inset: 0, zIndex: 40 }} />
          <div role="dialog" aria-label={S.ordersList.statusLabel}
            style={{ position: 'absolute', zIndex: 41, top: 'calc(100% + 6px)', left: 0, minWidth: 260, maxWidth: 340,
              background: 'var(--bg-card)', border: '1px solid var(--border-strong)', borderRadius: 'var(--radius-medium)', boxShadow: 'var(--shadow-overlay)', padding: 14 }}>
            {body}
          </div>
        </>
      ))}
    </div>
  );
}

/** The admin orders list opened by the Orders tile: every store's orders, newest first,
 *  loaded one page at a time from the server (never all at once). Search by order number
 *  or shop, filter by status, and page through; the shared dashboard date range applies. */
export function AdminOrdersList({ range, from, to, onOpenStore, title }: {
  range: AdminDashboardRange; from: string; to: string; onOpenStore: (id: number) => void;
  /** Heading above the list, naming what the list covers (for example the period or "All orders"). */
  title?: string;
}) {
  const isMobile = useMediaQuery('(max-width: 640px)');
  const [q, setQ] = useState('');
  const [statuses, setStatuses] = useState<string[]>([]);
  const [page, setPage] = useState(1);
  const [data, setData] = useState<AdminOrdersPage | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const seq = useRef(0);
  const statusParam = statuses.join(',');

  // Reset to the first page whenever the filters or the shared range change.
  useEffect(() => { setPage(1); }, [q, statusParam, range, from, to]);

  useEffect(() => {
    const mySeq = ++seq.current;
    setLoading(true);
    const timer = setTimeout(() => {
      adminApi.ordersList({ range, from, to, q: q.trim() || undefined, status: statusParam || undefined, page, size: PAGE_SIZE })
        .then((d) => { if (mySeq === seq.current) { setData(d); setError(null); setLoading(false); } })
        .catch((e) => { if (mySeq === seq.current) { setError(e instanceof ApiError ? e.message : S.loadError); setLoading(false); } });
    }, DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [q, statusParam, page, range, from, to]);

  const rows = data?.content ?? [];
  const total = data?.totalElements ?? 0;
  const totalPages = data?.totalPages ?? 1;
  const statusCounts = data?.statusCounts ?? {};

  type OrderRow = AdminOrdersPage['content'][number];
  const columns: TableColumn<OrderRow>[] = [
    { key: 'order', header: S.ordersList.colOrder, cell: (o) => `#${o.id}` },
    { key: 'shop', header: S.ordersList.colShop, cell: (o) => <span style={{ color: 'var(--primary-solid)', fontWeight: 600 }}>{o.shopName}</span> },
    { key: 'amount', header: S.ordersList.colAmount, align: 'right', cell: (o) => formatMoney(o.amount, o.currency) },
    { key: 'status', header: S.ordersList.colStatus, cell: (o) => <span style={{ color: 'var(--text-secondary)' }}>{titleCase(o.status)}</span> },
    { key: 'when', header: S.ordersList.colWhen, cell: (o) => <span style={{ color: 'var(--text-secondary)' }}>{formatDateTimeCompact(o.at)}</span> },
  ];

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      {title && <h4 style={{ ...adminText.heading, margin: 0 }}>{title}</h4>}
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
        <SearchField value={q} onChange={setQ} placeholder={S.ordersList.searchPlaceholder} ariaLabel={S.ordersList.searchPlaceholder}
          style={{ flex: '1 1 200px', maxWidth: 320 }} />
        <StatusFilter selected={statuses} counts={statusCounts} onChange={setStatuses} isMobile={isMobile} />
      </div>
      <span className="text-xs" style={{ color: 'var(--text-muted)', fontWeight: 600 }}>{S.ordersList.count(total)}</span>

      {error ? <div className="text-small" style={{ color: 'var(--error-color)' }}>{error}</div>
        : (
          // The Table shows its own row skeleton on the first load; a refetch keeps the
          // rows on screen, faded, so the list never blanks back to a loading line.
          <div style={{ opacity: loading && data ? 0.6 : 1 }}>
            <Table
              columns={columns}
              rows={rows}
              loading={loading}
              getKey={(o) => o.id}
              onRowClick={(o) => onOpenStore(o.shopId)}
              empty={<div className="text-small" style={{ color: 'var(--text-muted)' }}>{S.ordersList.none}</div>}
              renderCard={(o) => (
                <>
                  <div style={{ fontWeight: 700, color: 'var(--primary-solid)' }}>#{o.id} · {o.shopName}</div>
                  <div className="text-xs" style={{ color: 'var(--text-secondary)', marginTop: 2 }}>{formatMoney(o.amount, o.currency)} · {titleCase(o.status)} · {formatDateTimeCompact(o.at)}</div>
                </>
              )}
            />
          </div>
        )}

      {totalPages > 1 && (
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <button type="button" onClick={() => setPage((p) => Math.max(1, p - 1))} disabled={page <= 1} style={pagerBtn(page <= 1)}>{S.deleted.prev}</button>
          <span className="text-xs" style={{ color: 'var(--text-secondary)', fontWeight: 600 }}>{S.deleted.page(page, totalPages)}</span>
          <button type="button" onClick={() => setPage((p) => Math.min(totalPages, p + 1))} disabled={page >= totalPages} style={pagerBtn(page >= totalPages)}>{S.deleted.next}</button>
        </div>
      )}
    </div>
  );
}

function pagerBtn(disabled: boolean): React.CSSProperties {
  return {
    padding: '6px 12px', fontSize: 13, fontWeight: 600, borderRadius: 'var(--radius-field)',
    border: '1px solid var(--border-strong)', background: 'var(--bg-card)',
    color: disabled ? 'var(--text-muted)' : 'var(--text-secondary)', cursor: disabled ? 'default' : 'pointer', opacity: disabled ? 0.6 : 1,
  };
}
