import { useEffect, useRef, useState } from 'react';
import { adminApi, AdminOrdersPage, AdminDashboardRange, ApiError } from '../../lib/api';
import { formatMoney } from '../../lib/currency';
import { formatDateTimeCompact } from '../../lib/adminDatetime';
import { useMediaQuery } from '../../hooks/useMediaQuery';
import { ADMIN_FONT } from './adminTokens';
import { ADMIN_STRINGS as S } from './adminStrings';

const PAGE_SIZE = 25;
const DEBOUNCE_MS = 300;

/** The order statuses, for the status filter. Value '' means any status. */
const STATUSES = ['', 'PENDING', 'CONFIRMED', 'PREPARING', 'READY', 'OUT_FOR_DELIVERY', 'DELIVERED', 'COMPLETED', 'CANCELLED'] as const;

function titleCase(s: string): string {
  return s.split('_').map((w) => w.charAt(0) + w.slice(1).toLowerCase()).join(' ');
}

/** The admin orders list opened by the Orders tile: every store's orders, newest first,
 *  loaded one page at a time from the server (never all at once). Search by order number
 *  or shop, filter by status, and page through; the shared dashboard date range applies. */
export function AdminOrdersList({ range, from, to, onOpenStore }: {
  range: AdminDashboardRange; from: string; to: string; onOpenStore: (id: number) => void;
}) {
  const isMobile = useMediaQuery('(max-width: 640px)');
  const [q, setQ] = useState('');
  const [status, setStatus] = useState('');
  const [page, setPage] = useState(1);
  const [data, setData] = useState<AdminOrdersPage | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const seq = useRef(0);

  // Reset to the first page whenever the filters or the shared range change.
  useEffect(() => { setPage(1); }, [q, status, range, from, to]);

  useEffect(() => {
    const mySeq = ++seq.current;
    setLoading(true);
    const timer = setTimeout(() => {
      adminApi.ordersList({ range, from, to, q: q.trim() || undefined, status: status || undefined, page, size: PAGE_SIZE })
        .then((d) => { if (mySeq === seq.current) { setData(d); setError(null); setLoading(false); } })
        .catch((e) => { if (mySeq === seq.current) { setError(e instanceof ApiError ? e.message : S.loadError); setLoading(false); } });
    }, DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [q, status, page, range, from, to]);

  const rows = data?.content ?? [];
  const total = data?.totalElements ?? 0;
  const totalPages = data?.totalPages ?? 1;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={S.ordersList.searchPlaceholder} aria-label={S.ordersList.searchPlaceholder}
          style={{ flex: '1 1 200px', maxWidth: 320, padding: '8px 10px', borderRadius: 'var(--radius-field)', border: '1px solid var(--border-strong)', fontSize: ADMIN_FONT.body }} />
        <select value={status} onChange={(e) => setStatus(e.target.value)} aria-label={S.ordersList.statusLabel}
          style={{ padding: '8px 10px', borderRadius: 'var(--radius-field)', border: '1px solid var(--border-strong)', fontSize: ADMIN_FONT.body, background: 'var(--bg-card)' }}>
          {STATUSES.map((st) => <option key={st || 'all'} value={st}>{st === '' ? S.ordersList.anyStatus : titleCase(st)}</option>)}
        </select>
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
