import { useMemo, useState } from 'react';
import { AdminMerchantSummary } from '../../lib/api';
import { formatDateTime, formatDateTimeCompact } from '../../lib/adminDatetime';
import { useMediaQuery } from '../../hooks/useMediaQuery';
import { ADMIN_FONT } from './adminTokens';
import { ADMIN_STRINGS as S } from './adminStrings';

const PAGE_SIZE = 25;

/** The deleted-by-owner list opened by the Deleted tile: the shops an owner closed
 *  themselves (archived). Read-only reference — shop name, owner name and email as
 *  admins see them on store pages, and when it was deleted. Searchable by shop or
 *  owner, newest deletion first, paged so a long list never renders all at once. */
export function AdminDeletedList({ shops }: { shops: AdminMerchantSummary[] }) {
  const isMobile = useMediaQuery('(max-width: 640px)');
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);

  const all = useMemo(
    () => shops.filter((s) => s.status === 'ARCHIVED')
      .sort((a, b) => (b.archivedAt ?? '').localeCompare(a.archivedAt ?? '')),
    [shops],
  );
  const t = q.trim().toLowerCase();
  const matched = t
    ? all.filter((s) => `${s.name} ${s.ownerName} ${s.ownerEmail}`.toLowerCase().includes(t))
    : all;

  const totalPages = Math.max(1, Math.ceil(matched.length / PAGE_SIZE));
  const current = Math.min(page, totalPages);
  const rows = matched.slice((current - 1) * PAGE_SIZE, current * PAGE_SIZE);

  const onSearch = (v: string) => { setQ(v); setPage(1); };

  if (all.length === 0) {
    return <div className="text-xs" style={{ color: 'var(--text-muted)' }}>{S.deleted.none}</div>;
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      <input value={q} onChange={(e) => onSearch(e.target.value)} placeholder={S.deleted.searchPlaceholder} aria-label={S.deleted.searchPlaceholder}
        style={{ width: '100%', maxWidth: 320, padding: '8px 10px', borderRadius: 'var(--radius-field)', border: '1px solid var(--border-strong)', fontSize: ADMIN_FONT.body }} />
      <span className="text-xs" style={{ color: 'var(--text-muted)', fontWeight: 600 }}>{S.deleted.count(matched.length)}</span>

      {matched.length === 0 ? <div className="text-small" style={{ color: 'var(--text-muted)' }}>{S.deleted.noneMatch}</div>
        : isMobile ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {rows.map((s) => (
              <div key={s.id} style={{ border: '1px solid var(--border-subtle)', borderRadius: 'var(--radius-field)', background: 'var(--bg-card)', padding: 10 }}>
                <div style={{ fontWeight: 700 }}>{s.name}</div>
                <div className="text-xs" style={{ color: 'var(--text-secondary)', marginTop: 2 }}>{s.ownerName} · {s.ownerEmail}</div>
                <div className="text-xs" style={{ color: 'var(--text-muted)', marginTop: 2 }}>{S.shops.deletedWhen} {s.archivedAt ? formatDateTime(s.archivedAt) : '—'}</div>
              </div>
            ))}
          </div>
        ) : (
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: ADMIN_FONT.small, tableLayout: 'fixed' }}>
            <thead><tr style={{ textAlign: 'left', color: 'var(--text-secondary)' }}>
              <th style={{ padding: '4px 8px 4px 0' }}>{S.deleted.colShop}</th>
              <th style={{ padding: '4px 8px' }}>{S.deleted.colOwner}</th>
              <th style={{ padding: '4px 0 4px 8px', width: 130 }}>{S.deleted.colWhen}</th>
            </tr></thead>
            <tbody>
              {rows.map((s) => (
                <tr key={s.id} style={{ borderTop: '1px solid var(--border-subtle)' }}>
                  <td style={{ padding: '6px 8px 6px 0', minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis' }}>{s.name}</td>
                  <td style={{ padding: '6px 8px', minWidth: 0, color: 'var(--text-secondary)', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                    <span>{s.ownerName}</span>
                    <span className="text-xs" style={{ display: 'block', color: 'var(--text-muted)' }}>{s.ownerEmail}</span>
                  </td>
                  <td style={{ padding: '6px 0 6px 8px', color: 'var(--text-secondary)', overflowWrap: 'break-word' }}>{s.archivedAt ? formatDateTimeCompact(s.archivedAt) : '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}

      {matched.length > PAGE_SIZE && (
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <button type="button" onClick={() => setPage((p) => Math.max(1, p - 1))} disabled={current <= 1} style={pagerBtn(current <= 1)}>{S.deleted.prev}</button>
          <span className="text-xs" style={{ color: 'var(--text-secondary)', fontWeight: 600 }}>{S.deleted.page(current, totalPages)}</span>
          <button type="button" onClick={() => setPage((p) => Math.min(totalPages, p + 1))} disabled={current >= totalPages} style={pagerBtn(current >= totalPages)}>{S.deleted.next}</button>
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
