import { useEffect, useRef, useState } from 'react';
import { adminApi, AdminCustomersPage, ApiError } from '../../lib/api';
import { Table, type TableColumn } from '../Table';
import { ADMIN_FONT } from './adminTokens';
import { ADMIN_STRINGS as S } from './adminStrings';

const PAGE_SIZE = 25;
const DEBOUNCE_MS = 300;

/** The admin customers list opened by the Customers tile: shops with how many customers
 *  each holds, loaded one page at a time from the server and searchable by shop. It never
 *  shows an individual customer's name, phone or email. Clicking a shop opens it. */
export function AdminCustomersList({ onOpenStore }: { onOpenStore: (id: number) => void }) {
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);
  const [data, setData] = useState<AdminCustomersPage | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const seq = useRef(0);

  useEffect(() => { setPage(1); }, [q]);

  useEffect(() => {
    const mySeq = ++seq.current;
    setLoading(true);
    const timer = setTimeout(() => {
      adminApi.customersList({ q: q.trim() || undefined, page, size: PAGE_SIZE })
        .then((d) => { if (mySeq === seq.current) { setData(d); setError(null); setLoading(false); } })
        .catch((e) => { if (mySeq === seq.current) { setError(e instanceof ApiError ? e.message : S.loadError); setLoading(false); } });
    }, DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [q, page]);

  const rows = data?.content ?? [];
  const total = data?.totalElements ?? 0;
  const totalPages = data?.totalPages ?? 1;

  type CustRow = AdminCustomersPage['content'][number];
  const columns: TableColumn<CustRow>[] = [
    { key: 'shop', header: S.customersList.colShop, cell: (s) => <span style={{ color: 'var(--primary-solid)', fontWeight: 600 }}>{s.shopName}</span> },
    { key: 'customers', header: S.customersList.colCustomers, align: 'right', cell: (s) => <span style={{ color: 'var(--text-secondary)', whiteSpace: 'nowrap' }}>{S.shops.customerCount(s.customerCount)}</span> },
  ];

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={S.customersList.searchPlaceholder} aria-label={S.customersList.searchPlaceholder}
        style={{ width: '100%', maxWidth: 320, padding: '8px 10px', borderRadius: 'var(--radius-field)', border: '1px solid var(--border-strong)', fontSize: ADMIN_FONT.body }} />
      <span className="text-xs" style={{ color: 'var(--text-muted)', fontWeight: 600 }}>{S.customersList.count(total)}</span>

      {error ? <div className="text-small" style={{ color: 'var(--error-color)' }}>{error}</div>
        : rows.length === 0 ? <div className="text-small" style={{ color: 'var(--text-muted)' }}>{loading ? S.loading : S.customersList.none}</div>
        : (
          <div style={{ opacity: loading ? 0.6 : 1 }}>
            <Table
              columns={columns}
              rows={rows}
              getKey={(s) => s.shopId}
              onRowClick={(s) => onOpenStore(s.shopId)}
              renderCard={(s) => (
                <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10 }}>
                  <span style={{ color: 'var(--primary-solid)', fontWeight: 600 }}>{s.shopName}</span>
                  <span className="text-xs" style={{ color: 'var(--text-secondary)', whiteSpace: 'nowrap' }}>{S.shops.customerCount(s.customerCount)}</span>
                </div>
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
