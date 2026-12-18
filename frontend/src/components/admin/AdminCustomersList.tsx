import { useEffect, useRef, useState } from 'react';
import { adminApi, AdminCustomersPage, ApiError } from '../../lib/api';
import { Table, type TableColumn } from '../Table';
import { Button } from '../Button';
import { SearchField } from '../SearchField';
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
  const totalCustomers = data?.totalCustomers ?? 0;
  const totalPages = data?.totalPages ?? 1;

  type CustRow = AdminCustomersPage['content'][number];
  const columns: TableColumn<CustRow>[] = [
    { key: 'shop', header: S.customersList.colShop, cell: (s) => <span style={{ color: 'var(--primary-solid)', fontWeight: 600 }}>{s.shopName}</span> },
    { key: 'customers', header: S.customersList.colCustomers, align: 'right', cell: (s) => <span style={{ color: 'var(--text-secondary)', whiteSpace: 'nowrap' }}>{S.shops.customerCount(s.customerCount)}</span> },
  ];

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      <SearchField value={q} onChange={setQ} placeholder={S.customersList.searchPlaceholder} ariaLabel={S.customersList.searchPlaceholder}
        style={{ width: '100%', maxWidth: 320 }} />
      {/* The customer total matches the Customers tile; the shop count is the breakdown. */}
      <div className="text-xs" style={{ color: 'var(--text-muted)', fontWeight: 600, display: 'flex', gap: 6 }}>
        <span>{S.customersList.customerTotal(totalCustomers)}</span>
        <span aria-hidden="true">·</span>
        <span>{S.customersList.count(total)}</span>
      </div>

      {error ? <div className="text-small" style={{ color: 'var(--error-color)' }}>{error}</div>
        : (
          // First load shows the Table row skeleton; a refetch keeps the rows, faded.
          <div style={{ opacity: loading && data ? 0.6 : 1 }}>
            <Table
              columns={columns}
              rows={rows}
              loading={loading}
              getKey={(s) => s.shopId}
              onRowClick={(s) => onOpenStore(s.shopId)}
              empty={<div className="text-small" style={{ color: 'var(--text-muted)' }}>{S.customersList.none}</div>}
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
          <Button variant="secondary" size="small" onClick={() => setPage((p) => Math.max(1, p - 1))} disabled={page <= 1}>{S.deleted.prev}</Button>
          <span className="text-xs" style={{ color: 'var(--text-secondary)', fontWeight: 600 }}>{S.deleted.page(page, totalPages)}</span>
          <Button variant="secondary" size="small" onClick={() => setPage((p) => Math.min(totalPages, p + 1))} disabled={page >= totalPages}>{S.deleted.next}</Button>
        </div>
      )}
    </div>
  );
}
