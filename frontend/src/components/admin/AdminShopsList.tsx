import { useState } from 'react';
import { AdminMerchantSummary } from '../../lib/api';
import { formatDateTime, formatDateTimeCompact } from '../../lib/adminDatetime';
import { useMediaQuery } from '../../hooks/useMediaQuery';
import { ADMIN_FONT } from './adminTokens';
import { ADMIN_STRINGS as S } from './adminStrings';

const CHIPS = ['all', 'active', 'suspended', 'protected', 'deleted'] as const;

/** Which chip a shop belongs to. Active, Suspended and Deleted are the three
 *  mutually exclusive statuses that partition every shop, so their counts always
 *  add up to All. Protected is a cross-cutting tag on top (a protected shop is
 *  still Active or Suspended), shown as an extra chip and an inline tag. */
function inChip(s: AdminMerchantSummary, chip: string): boolean {
  switch (chip) {
    case 'active': return s.status === 'ACTIVE';
    case 'suspended': return s.status === 'SUSPENDED';
    case 'protected': return !!s.protectedFromDeletion && s.status !== 'ARCHIVED';
    case 'deleted': return s.status === 'ARCHIVED';
    default: return true; // all
  }
}

/** The shops drill-down opened by the Active shops tile and the Shops tile: a search box,
 *  All / Active / Suspended / Protected / Deleted chips each with their count, and a table
 *  (or compact cards on phones) of Shop, Owner, Status, Orders in the last 30 days and Last
 *  order, by name. Every shop is listed, deleted ones included (shown with the Deleted
 *  status), so the counts add up to the total. Clicking a row opens the shop. */
export function AdminShopsList({ shops, initialChip, onOpenStore }: {
  shops: AdminMerchantSummary[]; initialChip?: string; onOpenStore: (id: number) => void;
}) {
  const isMobile = useMediaQuery('(max-width: 640px)');
  const [q, setQ] = useState('');
  const [chip, setChip] = useState<string>(initialChip && CHIPS.includes(initialChip as typeof CHIPS[number]) ? initialChip : 'all');

  const counts = Object.fromEntries(CHIPS.map((c) => [c, shops.filter((s) => inChip(s, c)).length])) as Record<string, number>;
  const t = q.trim().toLowerCase();
  const rows = shops.filter((s) => {
    if (!inChip(s, chip)) return false;
    if (t && !`${s.name} ${s.ownerName} ${s.ownerEmail}`.toLowerCase().includes(t)) return false;
    return true;
  }).sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }));

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={S.shops.searchPlaceholder} aria-label={S.shops.searchPlaceholder}
        style={{ width: '100%', maxWidth: 320, padding: '8px 10px', borderRadius: 'var(--radius-field)', border: '1px solid var(--border-strong)', fontSize: ADMIN_FONT.body }} />
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
        <div role="group" aria-label="Shop status" style={{ display: 'inline-flex', flexWrap: 'wrap', border: '1px solid var(--border-strong)', borderRadius: 'var(--radius-field)', overflow: 'hidden' }}>
          {CHIPS.map((c, i) => {
            const on = chip === c;
            return (
              <button key={c} type="button" aria-pressed={on} onClick={() => setChip(c)}
                aria-label={`${S.shops.chips[c]} (${counts[c]})`}
                style={{ padding: '6px 12px', fontSize: 13, fontWeight: 600, cursor: 'pointer', border: 'none',
                  borderLeft: i === 0 ? 'none' : '1px solid var(--border-subtle)',
                  background: on ? 'var(--primary-solid)' : 'transparent', color: on ? 'white' : 'var(--text-secondary)' }}>
                {S.shops.chips[c]} <span style={{ opacity: 0.75, fontWeight: 500 }}>{counts[c]}</span>
              </button>
            );
          })}
        </div>
        <span className="text-xs" style={{ color: 'var(--text-muted)', fontWeight: 600 }}>{S.shops.count(rows.length)}</span>
      </div>

      {rows.length === 0 ? <div className="text-small" style={{ color: 'var(--text-muted)' }}>{S.shops.none}</div>
        : isMobile ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {rows.map((s) => (
              <button key={s.id} type="button" onClick={() => onOpenStore(s.id)}
                style={{ textAlign: 'left', cursor: 'pointer', border: '1px solid var(--border-subtle)', borderRadius: 'var(--radius-field)', background: 'var(--bg-card)', padding: 10 }}>
                <div style={{ fontWeight: 700, color: 'var(--primary-solid)' }}>{s.name}</div>
                <div className="text-xs" style={{ color: 'var(--text-secondary)', marginTop: 2 }}>{s.ownerName}</div>
                <div className="text-xs" style={{ color: 'var(--text-secondary)', marginTop: 2 }}>
                  {S.shops.status[s.status]}{s.protectedFromDeletion ? ` · ${S.shops.protectedTag}` : ''} · {s.ordersLast30Days} · {s.lastOrderAt ? formatDateTime(s.lastOrderAt) : '—'}
                </div>
              </button>
            ))}
          </div>
        ) : (
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: ADMIN_FONT.small, tableLayout: 'fixed' }}>
            <thead><tr style={{ textAlign: 'left', color: 'var(--text-secondary)' }}>
              <th style={{ padding: '4px 8px 4px 0' }}>{S.shops.colShop}</th>
              <th style={{ padding: '4px 8px' }}>{S.shops.colOwner}</th>
              <th style={{ padding: '4px 8px', width: 120 }}>{S.shops.colStatus}</th>
              <th style={{ padding: '4px 8px', textAlign: 'right', width: 110 }}>{S.shops.colOrders30}</th>
              <th style={{ padding: '4px 0 4px 8px', width: 130 }}>{S.shops.colLastOrder}</th>
            </tr></thead>
            <tbody>
              {rows.map((s) => (
                <tr key={s.id} style={{ borderTop: '1px solid var(--border-subtle)' }}>
                  <td style={{ padding: '6px 8px 6px 0', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                    <button type="button" onClick={() => onOpenStore(s.id)} style={linkBtn}>{s.name}</button>
                  </td>
                  <td style={{ padding: '6px 8px', color: 'var(--text-secondary)', overflow: 'hidden', textOverflow: 'ellipsis' }}>{s.ownerName}</td>
                  <td style={{ padding: '6px 8px', color: 'var(--text-secondary)' }}>{S.shops.status[s.status]}{s.protectedFromDeletion ? ` · ${S.shops.protectedTag}` : ''}</td>
                  <td style={{ padding: '6px 8px', textAlign: 'right' }}>{s.ordersLast30Days}</td>
                  <td style={{ padding: '6px 0 6px 8px', color: 'var(--text-secondary)', overflowWrap: 'break-word' }}>{s.lastOrderAt ? formatDateTimeCompact(s.lastOrderAt) : '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
    </div>
  );
}

const linkBtn: React.CSSProperties = {
  background: 'none', border: 'none', padding: 0, color: 'var(--primary-solid)', cursor: 'pointer',
  fontWeight: 600, fontSize: 'inherit', textAlign: 'left',
};
