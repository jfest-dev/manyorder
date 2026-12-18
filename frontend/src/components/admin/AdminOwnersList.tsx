import { useEffect, useRef, useState } from 'react';
import { adminApi, AdminOwnersPage, ApiError } from '../../lib/api';
import { formatDateTimeCompact } from '../../lib/adminDatetime';
import { Table, type TableColumn } from '../Table';
import { Button } from '../Button';
import { SearchField } from '../SearchField';
import { ADMIN_STRINGS as S } from './adminStrings';

const PAGE_SIZE = 25;
const DEBOUNCE_MS = 300;

/** The admin owners list opened by the Owners tile: merchant accounts, newest signup first,
 *  loaded one page at a time from the server and searchable by name or email. Account-level
 *  only: name, email, how many live shops they run and when they signed up. It never shows a
 *  phone number. With no search, its total matches the Owners tile. */
export function AdminOwnersList() {
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);
  const [data, setData] = useState<AdminOwnersPage | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const seq = useRef(0);

  useEffect(() => { setPage(1); }, [q]);

  useEffect(() => {
    const mySeq = ++seq.current;
    setLoading(true);
    const timer = setTimeout(() => {
      adminApi.ownersList({ q: q.trim() || undefined, page, size: PAGE_SIZE })
        .then((d) => { if (mySeq === seq.current) { setData(d); setError(null); setLoading(false); } })
        .catch((e) => { if (mySeq === seq.current) { setError(e instanceof ApiError ? e.message : S.loadError); setLoading(false); } });
    }, DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [q, page]);

  const rows = data?.content ?? [];
  const total = data?.totalElements ?? 0;
  const totalPages = data?.totalPages ?? 1;

  type OwnerRow = AdminOwnersPage['content'][number];
  const columns: TableColumn<OwnerRow>[] = [
    { key: 'owner', header: S.ownersList.colOwner, cell: (o) => <span style={{ fontWeight: 600 }}>{o.name}</span> },
    { key: 'email', header: S.ownersList.colEmail, cell: (o) => <span style={{ color: 'var(--text-secondary)' }}>{o.email}</span> },
    { key: 'shops', header: S.ownersList.colShops, align: 'right', cell: (o) => <span style={{ color: 'var(--text-secondary)', whiteSpace: 'nowrap' }}>{o.shopCount}</span> },
    { key: 'signedUp', header: S.ownersList.colSignedUp, cell: (o) => <span style={{ color: 'var(--text-secondary)' }}>{formatDateTimeCompact(o.signedUpAt)}</span> },
  ];

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      <SearchField value={q} onChange={setQ} placeholder={S.ownersList.searchPlaceholder} ariaLabel={S.ownersList.searchPlaceholder}
        style={{ width: '100%', maxWidth: 320 }} />
      <span className="text-xs" style={{ color: 'var(--text-muted)', fontWeight: 600 }}>{S.ownersList.count(total)}</span>

      {error ? <div className="text-small" style={{ color: 'var(--error-color)' }}>{error}</div>
        : (
          // First load shows the Table row skeleton; a refetch keeps the rows, faded.
          <div style={{ opacity: loading && data ? 0.6 : 1 }}>
            <Table
              columns={columns}
              rows={rows}
              loading={loading}
              getKey={(o) => o.userId}
              empty={<div className="text-small" style={{ color: 'var(--text-muted)' }}>{S.ownersList.none}</div>}
              renderCard={(o) => (
                <>
                  <div style={{ fontWeight: 700 }}>{o.name}</div>
                  <div className="text-xs" style={{ color: 'var(--text-secondary)', marginTop: 2 }}>{o.email}</div>
                  <div className="text-xs" style={{ color: 'var(--text-muted)', marginTop: 2 }}>{S.ownersList.shopCount(o.shopCount)} · {formatDateTimeCompact(o.signedUpAt)}</div>
                </>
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
