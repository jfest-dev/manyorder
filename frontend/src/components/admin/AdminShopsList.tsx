import { useState } from 'react';
import { AdminMerchantSummary } from '../../lib/api';
import { formatDateTime, formatDateTimeCompact } from '../../lib/adminDatetime';
import { Table, type TableColumn } from '../Table';
import { Button } from '../Button';
import { SearchField } from '../SearchField';
import { MerchantStatusBadge } from '../StatusBadge';
import { ADMIN_STRINGS as S } from './adminStrings';

const CHIPS = ['all', 'active', 'suspended', 'protected', 'deleted'] as const;
const PAGE_SIZE = 25;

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
  const [q, setQ] = useState('');
  const [chip, setChip] = useState<string>(initialChip && CHIPS.includes(initialChip as typeof CHIPS[number]) ? initialChip : 'all');
  const [page, setPage] = useState(1);

  const counts = Object.fromEntries(CHIPS.map((c) => [c, shops.filter((s) => inChip(s, c)).length])) as Record<string, number>;
  const t = q.trim().toLowerCase();
  const matched = shops.filter((s) => {
    if (!inChip(s, chip)) return false;
    if (t && !`${s.name} ${s.ownerName} ${s.ownerEmail}`.toLowerCase().includes(t)) return false;
    return true;
  }).sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }));

  const totalPages = Math.max(1, Math.ceil(matched.length / PAGE_SIZE));
  const current = Math.min(page, totalPages);
  const rows = matched.slice((current - 1) * PAGE_SIZE, current * PAGE_SIZE);

  const onSearch = (v: string) => { setQ(v); setPage(1); };
  const onChip = (c: string) => { setChip(c); setPage(1); };

  const columns: TableColumn<AdminMerchantSummary>[] = [
    { key: 'shop', header: S.shops.colShop, cell: (s) => <span style={{ fontWeight: 600, color: 'var(--primary-solid)' }}>{s.name}</span> },
    { key: 'owner', header: S.shops.colOwner, cell: (s) => <span style={{ color: 'var(--text-secondary)' }}>{s.ownerName}</span> },
    { key: 'status', header: S.shops.colStatus, cell: (s) => (
      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
        <MerchantStatusBadge status={s.status} label={S.shops.status[s.status]} />
        {s.protectedFromDeletion && <span className="text-xs" style={{ color: 'var(--text-muted)' }}>{S.shops.protectedTag}</span>}
      </span>
    ) },
    { key: 'orders', header: S.shops.colOrders30, align: 'right', cell: (s) => s.ordersLast30Days },
    { key: 'last', header: S.shops.colLastOrder, cell: (s) => <span style={{ color: 'var(--text-secondary)' }}>{s.lastOrderAt ? formatDateTimeCompact(s.lastOrderAt) : '-'}</span> },
  ];

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      <SearchField value={q} onChange={onSearch} placeholder={S.shops.searchPlaceholder} ariaLabel={S.shops.searchPlaceholder}
        style={{ width: '100%', maxWidth: 320 }} />
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
        <div role="group" aria-label="Shop status" style={{ display: 'inline-flex', flexWrap: 'wrap', border: '1px solid var(--border-strong)', borderRadius: 'var(--radius-field)', overflow: 'hidden' }}>
          {CHIPS.map((c, i) => {
            const on = chip === c;
            return (
              <button key={c} type="button" aria-pressed={on} onClick={() => onChip(c)}
                aria-label={`${S.shops.chips[c]} (${counts[c]})`}
                style={{ padding: '6px 12px', fontSize: 13, fontWeight: 600, cursor: 'pointer', border: 'none',
                  borderLeft: i === 0 ? 'none' : '1px solid var(--border-subtle)',
                  background: on ? 'var(--primary-solid)' : 'transparent', color: on ? 'white' : 'var(--text-secondary)' }}>
                {S.shops.chips[c]} <span style={{ opacity: 0.75, fontWeight: 500 }}>{counts[c]}</span>
              </button>
            );
          })}
        </div>
        <span className="text-xs" style={{ color: 'var(--text-muted)', fontWeight: 600 }}>{S.shops.count(matched.length)}</span>
      </div>

      {/* The list sits in a gap:12 panel; the card's own top spacing collapses here. */}
      <div>
        <Table
          columns={columns}
          rows={rows}
          getKey={(s) => s.id}
          onRowClick={(s) => onOpenStore(s.id)}
          empty={S.shops.none}
          renderCard={(s) => (
            <>
              <div style={{ fontWeight: 600, color: 'var(--primary-solid)' }}>{s.name}</div>
              <div className="text-xs" style={{ color: 'var(--text-secondary)', marginTop: 2 }}>{s.ownerName}</div>
              <div className="text-xs" style={{ color: 'var(--text-secondary)', marginTop: 4, display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                <MerchantStatusBadge status={s.status} label={S.shops.status[s.status]} />
                {s.protectedFromDeletion && <span>{S.shops.protectedTag}</span>}
                <span>{s.ordersLast30Days} · {s.lastOrderAt ? formatDateTime(s.lastOrderAt) : '-'}</span>
              </div>
            </>
          )}
        />
      </div>

      {matched.length > PAGE_SIZE && (
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <Button variant="secondary" size="small" onClick={() => setPage((p) => Math.max(1, p - 1))} disabled={current <= 1}>{S.deleted.prev}</Button>
          <span className="text-xs" style={{ color: 'var(--text-secondary)', fontWeight: 600 }}>{S.deleted.page(current, totalPages)}</span>
          <Button variant="secondary" size="small" onClick={() => setPage((p) => Math.min(totalPages, p + 1))} disabled={current >= totalPages}>{S.deleted.next}</Button>
        </div>
      )}
    </div>
  );
}
