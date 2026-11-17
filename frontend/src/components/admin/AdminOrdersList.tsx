import { useEffect, useRef, useState } from 'react';
import { ChevronDown, X } from 'lucide-react';
import { adminApi, AdminOrdersPage, AdminDashboardRange, ApiError, OrderStatus } from '../../lib/api';
import { formatMoney } from '../../lib/currency';
import { formatDateTimeCompact } from '../../lib/adminDatetime';
import { useMediaQuery } from '../../hooks/useMediaQuery';
import { STATUS_LABEL, toggle } from '../../lib/ordersFilters';
import { FilterGroup } from '../orders/FilterControls';
import { ADMIN_FONT } from './adminTokens';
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
        <button type="button" onClick={() => setOpen(false)} className="text-small"
          style={{ padding: '7px 14px', borderRadius: 'var(--radius-field)', border: 'none', background: 'var(--primary-solid)', color: 'var(--text-on-dark)', cursor: 'pointer', fontWeight: 600 }}>Done</button>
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
              borderTopLeftRadius: 'var(--radius-card)', borderTopRightRadius: 'var(--radius-card)', padding: '16px 16px 20px', boxShadow: 'var(--shadow-overlay)' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 16 }}>
              <h3 style={{ margin: 0, fontSize: 16, fontWeight: 700 }}>{S.ordersList.statusLabel}</h3>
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
              background: 'var(--bg-card)', border: '1px solid var(--border-strong)', borderRadius: 'var(--radius-card)', boxShadow: 'var(--shadow-overlay)', padding: 14 }}>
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
export function AdminOrdersList({ range, from, to, onOpenStore }: {
  range: AdminDashboardRange; from: string; to: string; onOpenStore: (id: number) => void;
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

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={S.ordersList.searchPlaceholder} aria-label={S.ordersList.searchPlaceholder}
          style={{ flex: '1 1 200px', maxWidth: 320, padding: '8px 10px', borderRadius: 'var(--radius-field)', border: '1px solid var(--border-strong)', fontSize: ADMIN_FONT.body }} />
        <StatusFilter selected={statuses} counts={statusCounts} onChange={setStatuses} isMobile={isMobile} />
      </div>
      <span className="text-xs" style={{ color: 'var(--text-muted)', fontWeight: 600 }}>{S.ordersList.count(total)}</span>

      {error ? <div className="text-small" style={{ color: 'var(--error-color)' }}>{error}</div>
        : rows.length === 0 ? <div className="text-small" style={{ color: 'var(--text-muted)' }}>{loading ? S.loading : S.ordersList.none}</div>
        : isMobile ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8, opacity: loading ? 0.6 : 1 }}>
            {rows.map((o) => (
              <button key={o.id} type="button" onClick={() => onOpenStore(o.shopId)}
                style={{ textAlign: 'left', cursor: 'pointer', border: '1px solid var(--border-subtle)', borderRadius: 'var(--radius-field)', background: 'var(--bg-card)', padding: 10 }}>
                <div style={{ fontWeight: 700, color: 'var(--primary-solid)' }}>#{o.id} · {o.shopName}</div>
                <div className="text-xs" style={{ color: 'var(--text-secondary)', marginTop: 2 }}>{formatMoney(o.amount, o.currency)} · {titleCase(o.status)} · {formatDateTimeCompact(o.at)}</div>
              </button>
            ))}
          </div>
        ) : (
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: ADMIN_FONT.small, tableLayout: 'fixed', opacity: loading ? 0.6 : 1 }}>
            <thead><tr style={{ textAlign: 'left', color: 'var(--text-secondary)' }}>
              <th style={{ padding: '4px 8px 4px 0', width: 70 }}>{S.ordersList.colOrder}</th>
              <th style={{ padding: '4px 8px' }}>{S.ordersList.colShop}</th>
              <th style={{ padding: '4px 8px', textAlign: 'right', width: 110 }}>{S.ordersList.colAmount}</th>
              <th style={{ padding: '4px 8px', width: 120 }}>{S.ordersList.colStatus}</th>
              <th style={{ padding: '4px 0 4px 8px', width: 130 }}>{S.ordersList.colWhen}</th>
            </tr></thead>
            <tbody>
              {rows.map((o) => (
                <tr key={o.id} style={{ borderTop: '1px solid var(--border-subtle)' }}>
                  <td style={{ padding: '6px 8px 6px 0' }}>#{o.id}</td>
                  <td style={{ padding: '6px 8px', minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis' }}>
                    <button type="button" onClick={() => onOpenStore(o.shopId)} style={linkBtn}>{o.shopName}</button>
                  </td>
                  <td style={{ padding: '6px 8px', textAlign: 'right' }}>{formatMoney(o.amount, o.currency)}</td>
                  <td style={{ padding: '6px 8px', color: 'var(--text-secondary)' }}>{titleCase(o.status)}</td>
                  <td style={{ padding: '6px 0 6px 8px', color: 'var(--text-secondary)', overflowWrap: 'break-word' }}>{formatDateTimeCompact(o.at)}</td>
                </tr>
              ))}
            </tbody>
          </table>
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

const linkBtn: React.CSSProperties = {
  background: 'none', border: 'none', padding: 0, color: 'var(--primary-solid)', cursor: 'pointer',
  fontWeight: 600, fontSize: 'inherit', textAlign: 'left',
};

function pagerBtn(disabled: boolean): React.CSSProperties {
  return {
    padding: '6px 12px', fontSize: 13, fontWeight: 600, borderRadius: 'var(--radius-field)',
    border: '1px solid var(--border-strong)', background: 'var(--bg-card)',
    color: disabled ? 'var(--text-muted)' : 'var(--text-secondary)', cursor: disabled ? 'default' : 'pointer', opacity: disabled ? 0.6 : 1,
  };
}
