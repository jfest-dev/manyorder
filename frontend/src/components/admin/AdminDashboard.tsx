import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  adminApi, ApiError, AdminDashboard as DashboardData, AdminDashboardRange,
  AdminDashboardTrend, AdminDashboardActionItem, AdminDashboardDropStep, AdminDashboardEntity,
  AdminMetrics, AdminAuditLogEntry, AdminMerchantSummary,
} from '../../lib/api';
import { formatMoney } from '../../lib/currency';
import { formatDateTime } from '../../lib/adminDatetime';
import { useMediaQuery } from '../../hooks/useMediaQuery';
import { ADMIN_FONT } from './adminTokens';
import { ADMIN_STRINGS as S } from './adminStrings';
import { readableAction } from './adminActions';
import { DatePicker } from '../DatePicker';
import { waLink } from '../../lib/whatsapp';
import { AdminShopsList } from './AdminShopsList';

interface Props {
  onOpenStore: (id: number) => void;
  onOpenActivity?: () => void;
  metrics?: AdminMetrics | null;
  recentActions?: AdminAuditLogEntry[];
}

const RANGE_CHIPS: { key: AdminDashboardRange; label: string }[] = [
  { key: 'today', label: S.dates.today }, { key: 'yesterday', label: S.dates.yesterday },
  { key: '7d', label: S.dates.last7 }, { key: '30d', label: S.dates.last30 },
  { key: 'month', label: S.dates.thisMonth }, { key: 'custom', label: S.dates.custom },
];
const MAX_DAYS = 366;
const NEEDS_ACTION_TOP = 5;

export function AdminDashboard({ onOpenStore, onOpenActivity, metrics, recentActions }: Props) {
  const [searchParams, setSearchParams] = useSearchParams();
  const RANGES: AdminDashboardRange[] = ['today', 'yesterday', '7d', '30d', 'month', 'custom'];
  const range: AdminDashboardRange = RANGES.includes(searchParams.get('range') as AdminDashboardRange)
    ? (searchParams.get('range') as AdminDashboardRange) : 'today';
  const from = searchParams.get('from') || '';
  const to = searchParams.get('to') || '';
  const setRange = (r: AdminDashboardRange) => setSearchParams((prev) => {
    const p = new URLSearchParams(prev); p.set('range', r);
    if (r !== 'custom') { p.delete('from'); p.delete('to'); }
    return p;
  }, { replace: false });
  const setFrom = (v: string) => setSearchParams((prev) => { const p = new URLSearchParams(prev); p.set('from', v); return p; }, { replace: true });
  const setTo = (v: string) => setSearchParams((prev) => { const p = new URLSearchParams(prev); p.set('to', v); return p; }, { replace: true });
  const [data, setData] = useState<DashboardData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  // One drill-down open at a time, across both tile rows.
  const [open, setOpen] = useState<string | null>(null);
  const [shops, setShops] = useState<AdminMerchantSummary[] | null>(null);

  const isCustom = range === 'custom';
  const days = isCustom && from && to ? Math.floor((Date.parse(to + 'T00:00:00Z') - Date.parse(from + 'T00:00:00Z')) / 86400000) + 1 : 0;
  const customMsg = isCustom && from && to && from > to ? S.dates.startAfterEnd : isCustom && days > MAX_DAYS ? S.dates.tooLong : '';
  const valid = !isCustom || (!!from && !!to && from <= to && days <= MAX_DAYS);

  useEffect(() => {
    if (!valid) return;
    let cancelled = false;
    setLoading(true); setError(null);
    adminApi.dashboard(isCustom ? { range: 'custom', from, to } : { range })
      .then((d) => { if (!cancelled) { setData(d); setLoading(false); } })
      .catch((e) => { if (!cancelled) { setError(e instanceof ApiError ? e.message : S.loadError); setLoading(false); } });
    return () => { cancelled = true; };
  }, [range, from, to, isCustom, valid]);

  // Shops data (for the Active shops, Shops, Deleted and Customers drill-downs), loaded once.
  const needsShops = ['active', 'shops', 'deleted', 'customers'].includes(open ?? '');
  useEffect(() => {
    if (!needsShops || shops != null) return;
    let cancelled = false;
    adminApi.listMerchants().then((m) => { if (!cancelled) setShops(m); }).catch(() => { if (!cancelled) setShops([]); });
    return () => { cancelled = true; };
  }, [needsShops, shops]);

  const toggle = (k: string) => setOpen((cur) => (cur === k ? null : k));

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20, marginTop: 20 }}>
      {data && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <TilesRow r={data.rightNow} metrics={metrics} open={open} onToggle={toggle} />
          <DrillDown open={open} r={data.rightNow} metrics={metrics} shops={shops}
            latestOrders={data.happened.latestOrders} onOpenStore={onOpenStore} />
        </div>
      )}
      <Dates range={range} setRange={setRange} from={from} setFrom={setFrom} to={to} setTo={setTo} customMsg={customMsg} />
      {error ? <p className="text-small" style={{ color: 'var(--error-color)' }}>{error}</p>
        : !data ? <p className="text-small" style={{ color: 'var(--text-secondary)' }}>{S.loading}</p>
        : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 20, opacity: loading ? 0.6 : 1 }}>
            <WhatHappened data={data} onOpenStore={onOpenStore} />
            <NeedsAction items={data.needsAction} onOpenStore={onOpenStore} />
            <Panel title={S.dropOff.title}><DropOff steps={data.dropOff} /></Panel>
            <Panel title={S.recentActions.title}><RecentActions actions={recentActions ?? []} onOpenActivity={onOpenActivity} /></Panel>
          </div>
        )}
    </div>
  );
}

function HelpDot({ text }: { text: string }) {
  const [o, setO] = useState(false);
  return (
    <span style={{ position: 'relative', display: 'inline-block' }}>
      <button type="button" aria-label={o ? 'Hide help' : 'Show help'} aria-expanded={o} onClick={() => setO((v) => !v)}
        style={{ width: 16, height: 16, lineHeight: '14px', borderRadius: '50%', border: '1px solid var(--border-strong)',
          background: 'var(--bg-card)', color: 'var(--text-secondary)', fontSize: 11, fontWeight: 700, cursor: 'pointer', padding: 0 }}>?</button>
      {o && <span className="text-xs" role="note" style={{ position: 'absolute', top: 20, left: 0, zIndex: 5, width: 200,
        background: 'var(--bg-card)', border: '1px solid var(--border-subtle)', borderRadius: 6, padding: '6px 8px',
        color: 'var(--text-secondary)', boxShadow: '0 2px 8px rgba(0,0,0,0.12)' }}>{text}</span>}
    </span>
  );
}

function Panel({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section style={{ border: '1px solid var(--border-subtle)', borderRadius: 'var(--radius-medium)', background: 'var(--bg-card)', padding: 16 }}>
      <h3 style={{ fontSize: ADMIN_FONT.heading, fontWeight: 700, margin: '0 0 12px' }}>{title}</h3>
      {children}
    </section>
  );
}

function Dates({ range, setRange, from, setFrom, to, setTo, customMsg }: {
  range: AdminDashboardRange; setRange: (r: AdminDashboardRange) => void;
  from: string; setFrom: (s: string) => void; to: string; setTo: (s: string) => void; customMsg: string;
}) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      <div role="group" aria-label="Dates" style={{ display: 'inline-flex', flexWrap: 'wrap', border: '1px solid var(--border-strong)', borderRadius: 'var(--radius-field)', overflow: 'hidden', background: 'var(--bg-card)', alignSelf: 'flex-start' }}>
        {RANGE_CHIPS.map((c, i) => {
          const on = c.key === range;
          return (
            <button key={c.key} type="button" onClick={() => setRange(c.key)} aria-pressed={on}
              style={{ padding: '8px 12px', fontSize: 13, fontWeight: 600, cursor: 'pointer', border: 'none',
                borderLeft: i === 0 ? 'none' : '1px solid var(--border-subtle)',
                background: on ? 'var(--primary-solid)' : 'transparent', color: on ? 'white' : 'var(--text-secondary)' }}>{c.label}</button>
          );
        })}
      </div>
      {range === 'custom' && (
        <div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, alignItems: 'flex-end' }}>
            <div style={{ minWidth: 150 }}>
              <label className="text-xs" style={{ color: 'var(--text-secondary)', display: 'block', marginBottom: 6 }}>{S.dates.from}</label>
              <DatePicker value={from} onChange={setFrom} placeholder={S.dates.from} ariaLabel="Start date" />
            </div>
            <div style={{ minWidth: 150 }}>
              <label className="text-xs" style={{ color: 'var(--text-secondary)', display: 'block', marginBottom: 6 }}>{S.dates.to}</label>
              <DatePicker value={to} onChange={setTo} min={from || undefined} placeholder={S.dates.to} ariaLabel="End date" />
            </div>
          </div>
          {customMsg && <p className="text-small" style={{ color: 'var(--error-color)', margin: '8px 0 0' }}>{customMsg}</p>}
        </div>
      )}
    </div>
  );
}

function Arrow({ t }: { t: AdminDashboardTrend }) {
  if (t.previous == null) return null;
  const diff = t.current - t.previous;
  if (diff === 0) return <span className="text-xs" style={{ color: 'var(--text-muted)' }}> · no change {S.happened.vsBefore}</span>;
  const up = diff > 0;
  return <span className="text-xs" style={{ color: up ? 'var(--success-color, #12805c)' : 'var(--error-color)' }}> · {up ? '▲' : '▼'} {Math.abs(diff)} {S.happened.vsBefore}</span>;
}

function Tile({ label, help, children }: { label: string; help?: string; children: React.ReactNode }) {
  return (
    <div style={{ flex: '1 1 180px', minWidth: 160, border: '1px solid var(--border-subtle)', borderRadius: 'var(--radius-medium)', background: 'var(--bg-card)', padding: 14 }}>
      <div className="text-xs" style={{ color: 'var(--text-secondary)', fontWeight: 600, display: 'flex', alignItems: 'center', gap: 6 }}>{label}{help && <HelpDot text={help} />}</div>
      <div style={{ marginTop: 6 }}>{children}</div>
    </div>
  );
}

function OpenTile({ k, label, n, open, onToggle }: { k: string; label: string; n: number; open: string | null; onToggle: (k: string) => void }) {
  const on = open === k;
  return (
    <button type="button" aria-expanded={on} aria-label={`${label}: ${n}`} onClick={() => onToggle(k)}
      style={{ flex: '1 1 150px', minWidth: 140, textAlign: 'left', cursor: 'pointer', background: 'var(--bg-card)',
        border: on ? '1px solid var(--primary-solid)' : '1px solid var(--border-subtle)', borderRadius: 'var(--radius-medium)', padding: 14 }}>
      <div style={{ fontSize: ADMIN_FONT.metric, fontWeight: 800 }}>{n}</div>
      <div className="text-xs" style={{ color: 'var(--text-secondary)', fontWeight: 600 }}>{label}</div>
    </button>
  );
}

/** Both tile rows: the five live counts, then the four totals. Each opens a drill-down. */
function TilesRow({ r, metrics, open, onToggle }: { r: DashboardData['rightNow']; metrics?: AdminMetrics | null; open: string | null; onToggle: (k: string) => void }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12 }}>
        <OpenTile k="active" label={S.rightNow.activeStores} n={r.activeStores} open={open} onToggle={onToggle} />
        <OpenTile k="suspended" label={S.rightNow.suspendedStores} n={r.suspendedStores} open={open} onToggle={onToggle} />
        <OpenTile k="protected" label={S.rightNow.protectedStores} n={r.protectedStores} open={open} onToggle={onToggle} />
        <OpenTile k="o7" label={S.rightNow.ownersActive7} n={r.ownersActive7Days} open={open} onToggle={onToggle} />
        <OpenTile k="o30" label={S.rightNow.ownersActive30} n={r.ownersActive30Days} open={open} onToggle={onToggle} />
      </div>
      {metrics && (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12 }}>
          <OpenTile k="shops" label={S.totals.merchants} n={metrics.totalMerchants} open={open} onToggle={onToggle} />
          <OpenTile k="deleted" label={S.totals.archived} n={metrics.archivedMerchants} open={open} onToggle={onToggle} />
          <OpenTile k="orders" label={S.totals.orders} n={metrics.totalOrders} open={open} onToggle={onToggle} />
          <OpenTile k="customers" label={S.totals.customers} n={metrics.totalCustomers} open={open} onToggle={onToggle} />
        </div>
      )}
    </div>
  );
}

function NamesList({ list, total, onOpenStore }: { list: AdminDashboardEntity[]; total: number; onOpenStore: (id: number) => void }) {
  if (list.length === 0) return <div className="text-xs" style={{ color: 'var(--text-muted)' }}>No names to show.</div>;
  return (
    <>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'baseline' }}>
        {list.map((e) => e.kind === 'store'
          ? <button key={`s-${e.id}`} type="button" onClick={() => onOpenStore(e.id)} style={{ ...linkBtn, fontSize: ADMIN_FONT.caption }}>{e.name}</button>
          : <span key={`u-${e.id}`} className="text-xs" style={{ color: 'var(--text-secondary)' }}>{e.name}</span>)}
      </div>
      {total > list.length && <div className="text-xs" style={{ color: 'var(--text-muted)', marginTop: 6 }}>+{total - list.length} more</div>}
    </>
  );
}

/** The expanded drill-down for whichever tile is open. */
function DrillDown({ open, r, metrics, shops, latestOrders, onOpenStore }: {
  open: string | null; r: DashboardData['rightNow']; metrics?: AdminMetrics | null;
  shops: AdminMerchantSummary[] | null; latestOrders: DashboardData['happened']['latestOrders']; onOpenStore: (id: number) => void;
}) {
  if (!open) return null;
  const box: React.CSSProperties = { border: '1px solid var(--border-subtle)', borderRadius: 'var(--radius-medium)', background: 'var(--bg-card)', padding: 14 };
  const loading = <div className="text-xs" style={{ color: 'var(--text-muted)' }}>{S.loading}</div>;

  if (open === 'active' || open === 'shops') {
    return <div style={box}>{shops == null ? loading : <AdminShopsList shops={shops} initialChip={open === 'active' ? 'active' : 'all'} onOpenStore={onOpenStore} />}</div>;
  }
  if (open === 'suspended') return <div style={box}><NamesList list={r.suspendedStoreList} total={r.suspendedStores} onOpenStore={onOpenStore} /></div>;
  if (open === 'protected') return <div style={box}><NamesList list={r.protectedStoreList} total={r.protectedStores} onOpenStore={onOpenStore} /></div>;
  if (open === 'o7') return <div style={box}><NamesList list={r.ownersActive7List} total={r.ownersActive7Days} onOpenStore={onOpenStore} /></div>;
  if (open === 'o30') return <div style={box}><NamesList list={r.ownersActive30List} total={r.ownersActive30Days} onOpenStore={onOpenStore} /></div>;

  if (open === 'deleted') {
    if (shops == null) return <div style={box}>{loading}</div>;
    const archived = shops.filter((s) => s.status === 'ARCHIVED').sort((a, b) => (b.archivedAt ?? '').localeCompare(a.archivedAt ?? ''));
    return <div style={box}>{archived.length === 0 ? <div className="text-xs" style={{ color: 'var(--text-muted)' }}>{S.shops.none}</div> : (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
        {archived.map((s) => (
          <div key={s.id} style={{ display: 'flex', justifyContent: 'space-between', gap: 10 }}>
            <span style={{ fontSize: ADMIN_FONT.body }}>{s.name}</span>
            <span className="text-xs" style={{ color: 'var(--text-muted)', whiteSpace: 'nowrap' }}>{s.archivedAt ? `${S.shops.deletedWhen} ${formatDateTime(s.archivedAt)}` : '—'}</span>
          </div>
        ))}
      </div>
    )}</div>;
  }
  if (open === 'customers') {
    if (shops == null) return <div style={box}>{loading}</div>;
    const live = shops.filter((s) => s.status !== 'ARCHIVED').sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }));
    // Shops only, with a count each: never a customer's name or phone number.
    return <div style={box}><div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
      {live.map((s) => (
        <div key={s.id} style={{ display: 'flex', justifyContent: 'space-between', gap: 10 }}>
          <button type="button" onClick={() => onOpenStore(s.id)} style={linkBtn}>{s.name}</button>
          <span className="text-xs" style={{ color: 'var(--text-secondary)', whiteSpace: 'nowrap' }}>{S.shops.customerCount(s.customerCount)}</span>
        </div>
      ))}
    </div></div>;
  }
  if (open === 'orders') {
    return <div style={box}>{latestOrders.length === 0 ? <div className="text-xs" style={{ color: 'var(--text-muted)' }}>{S.happened.noOrders}</div> : (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
        {latestOrders.map((o) => (
          <div key={o.id} style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 10 }}>
            <button type="button" onClick={() => onOpenStore(o.storeId)} style={linkBtn}>{o.storeName}</button>
            <span className="text-xs" style={{ color: 'var(--text-secondary)', whiteSpace: 'nowrap' }}>{formatMoney(o.amount, o.currency)} · {titleCase(o.status)} · {formatDateTime(o.at)}</span>
          </div>
        ))}
      </div>
    )}{metrics && <div className="text-xs" style={{ color: 'var(--text-muted)', marginTop: 6 }}>Showing the latest for the chosen dates.</div>}</div>;
  }
  return null;
}

function WhatHappened({ data, onOpenStore }: { data: DashboardData; onOpenStore: (id: number) => void }) {
  const h = data.happened;
  const isMobile = useMediaQuery('(max-width: 640px)');
  return (
    <Panel title={S.happened.title}>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12 }}>
        <Tile label={S.happened.orders}><span style={{ fontSize: ADMIN_FONT.metric, fontWeight: 800 }}>{h.orders.current}</span><Arrow t={h.orders} /></Tile>
        <Tile label={S.happened.sales} help={S.happened.salesHelp}>
          {h.sales.length === 0 ? <span style={{ fontSize: ADMIN_FONT.metric, fontWeight: 800 }}>—</span>
            : h.sales.map((s) => <div key={s.currency} style={{ fontSize: ADMIN_FONT.body, fontWeight: 700 }}>{formatMoney(s.value, s.currency)}</div>)}
        </Tile>
        <Tile label={S.happened.signUps}><span style={{ fontSize: ADMIN_FONT.metric, fontWeight: 800 }}>{h.signUps.current}</span><Arrow t={h.signUps} /></Tile>
        <Tile label={S.happened.signIns} help={S.happened.signInsHelp}><span style={{ fontSize: ADMIN_FONT.metric, fontWeight: 800 }}>{h.signIns.current}</span><Arrow t={h.signIns} /></Tile>
      </div>
      <h4 style={{ fontSize: ADMIN_FONT.body, fontWeight: 700, margin: '18px 0 8px' }}>{S.happened.storesTitle}</h4>
      {isMobile ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {h.stores.map((s) => (
            <button key={s.id} type="button" onClick={() => onOpenStore(s.id)}
              style={{ textAlign: 'left', cursor: 'pointer', border: '1px solid var(--border-subtle)', borderRadius: 'var(--radius-field)', background: 'var(--bg-card)', padding: 10 }}>
              <div style={{ fontWeight: 700, color: 'var(--primary-solid)' }}>{s.name}</div>
              <div className="text-xs" style={{ color: 'var(--text-secondary)', marginTop: 2 }}>{s.orders} {S.happened.colOrders.toLowerCase()} · {formatMoney(s.sales, s.currency)} · {s.lastOrderAt ? formatDateTime(s.lastOrderAt) : '—'}</div>
            </button>
          ))}
        </div>
      ) : (
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: ADMIN_FONT.small, tableLayout: 'fixed' }}>
          <thead><tr style={{ textAlign: 'left', color: 'var(--text-secondary)' }}>
            <th style={{ padding: '4px 8px 4px 0' }}>{S.happened.colStore}</th>
            <th style={{ padding: '4px 8px', textAlign: 'right', width: 90 }}>{S.happened.colOrders}</th>
            <th style={{ padding: '4px 8px', textAlign: 'right', width: 140 }}>{S.happened.colSales}</th>
            <th style={{ padding: '4px 0 4px 8px', width: 180 }}>{S.happened.colLastOrder}</th>
          </tr></thead>
          <tbody>
            {h.stores.map((s) => (
              <tr key={s.id} style={{ borderTop: '1px solid var(--border-subtle)' }}>
                <td style={{ padding: '6px 8px 6px 0', overflow: 'hidden', textOverflow: 'ellipsis' }}><button type="button" onClick={() => onOpenStore(s.id)} style={linkBtn}>{s.name}</button></td>
                <td style={{ padding: '6px 8px', textAlign: 'right' }}>{s.orders}</td>
                <td style={{ padding: '6px 8px', textAlign: 'right' }}>{formatMoney(s.sales, s.currency)}</td>
                <td style={{ padding: '6px 0 6px 8px', color: 'var(--text-secondary)', whiteSpace: 'nowrap' }}>{s.lastOrderAt ? formatDateTime(s.lastOrderAt) : '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <h4 style={{ fontSize: ADMIN_FONT.body, fontWeight: 700, margin: '18px 0 8px' }}>{S.happened.latestTitle}</h4>
      {h.latestOrders.length === 0 ? <div className="text-small" style={{ color: 'var(--text-muted)' }}>{S.happened.noOrders}</div> : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          {h.latestOrders.map((o) => (
            <div key={o.id} style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 10 }}>
              <button type="button" onClick={() => onOpenStore(o.storeId)} style={linkBtn}>{o.storeName}</button>
              <span className="text-xs" style={{ color: 'var(--text-secondary)', whiteSpace: 'nowrap' }}>{formatMoney(o.amount, o.currency)} · {titleCase(o.status)} · {formatDateTime(o.at)}</span>
            </div>
          ))}
        </div>
      )}
    </Panel>
  );
}

function remindedAgo(iso: string): string {
  const then = Date.parse(iso);
  if (Number.isNaN(then)) return '';
  const days = Math.floor((Date.now() - then) / 86_400_000);
  if (days <= 0) return 'Reminded today';
  return days === 1 ? 'Reminded 1 day ago' : `Reminded ${days} days ago`;
}

interface ShopRow {
  storeId: number | null; userId: number | null; name: string; kinds: string[]; waitingCount: number;
  ownerEmail: string | null; ownerPhone: string | null; ownerEmailVerified: boolean | null; lastRemindedAt: string | null;
}

function groupNeedsAction(items: AdminDashboardActionItem[]): ShopRow[] {
  const byStore = new Map<number, ShopRow>();
  const people: ShopRow[] = [];
  for (const a of items) {
    if (a.storeId == null) {
      people.push({ storeId: null, userId: a.userId, name: a.name, kinds: [a.kind], waitingCount: 0,
        ownerEmail: a.ownerEmail, ownerPhone: a.ownerPhone, ownerEmailVerified: a.ownerEmailVerified, lastRemindedAt: a.lastRemindedAt });
      continue;
    }
    const row = byStore.get(a.storeId) ?? {
      storeId: a.storeId, userId: null, name: a.name, kinds: [], waitingCount: 0,
      ownerEmail: a.ownerEmail, ownerPhone: a.ownerPhone, ownerEmailVerified: a.ownerEmailVerified, lastRemindedAt: a.lastRemindedAt,
    };
    if (a.kind === 'order_waiting') row.waitingCount += 1;
    if (!row.kinds.includes(a.kind)) row.kinds.push(a.kind);
    row.ownerEmail = row.ownerEmail ?? a.ownerEmail;
    row.ownerPhone = row.ownerPhone ?? a.ownerPhone;
    row.lastRemindedAt = row.lastRemindedAt ?? a.lastRemindedAt;
    byStore.set(a.storeId, row);
  }
  return [...byStore.values(), ...people];
}

/** The category a row belongs to for the chips. A shop with several problems appears under
 *  each matching chip, but only once under All. */
function rowCategories(row: ShopRow): string[] {
  if (row.storeId == null) return ['no_shop'];
  const cats: string[] = [];
  if (row.kinds.includes('store_no_products')) cats.push('no_products');
  if (row.kinds.includes('store_no_recent_orders')) cats.push('no_orders');
  if (row.kinds.includes('order_waiting')) cats.push('waiting');
  if (row.kinds.includes('store_suspended') && cats.length === 0) cats.push('no_orders');
  return cats;
}

function problemTags(row: ShopRow): string[] {
  if (row.storeId == null) return [];
  const order = ['store_suspended', 'store_no_products', 'store_no_recent_orders', 'order_waiting'];
  return order.filter((k) => row.kinds.includes(k)).map((k) => {
    const t = S.needsAction.phrases[k] ?? k;
    return k === 'order_waiting' ? t.replace('{n}', String(row.waitingCount)) : t;
  });
}

function rowAction(row: ShopRow): string {
  const key = row.storeId == null ? 'signed_up_no_store'
    : (['store_suspended', 'order_waiting', 'store_no_products', 'store_no_recent_orders'].find((k) => row.kinds.includes(k)) ?? '');
  return S.needsAction.action[key] ?? '';
}

/** A reminder makes sense only for a shop with no products or an order waiting; a shop with
 *  no orders in 7 days is information only. A person with a verified email can be reminded. */
function canRemindRow(row: ShopRow): boolean {
  if (row.storeId == null) return !!row.ownerEmail && row.ownerEmailVerified === true;
  return row.kinds.includes('store_no_products') || row.kinds.includes('order_waiting');
}

const CATEGORY_ORDER = ['all', 'no_shop', 'no_products', 'no_orders', 'waiting'];

export function NeedsAction({ items, onOpenStore }: { items: AdminDashboardActionItem[]; onOpenStore: (id: number) => void }) {
  const [remind, setRemind] = useState<Record<string, { at?: string; busy?: boolean; msg?: string }>>({});
  const [showAll, setShowAll] = useState(false);
  const [cat, setCat] = useState('all');
  const [copied, setCopied] = useState<string | null>(null);
  const [dialog, setDialog] = useState<{ key: string; storeId: number | null; userId: number | null; subject: string; message: string } | null>(null);

  const rows = groupNeedsAction(items);
  const counts: Record<string, number> = { all: rows.length };
  for (const c of ['no_shop', 'no_products', 'no_orders', 'waiting']) counts[c] = rows.filter((r) => rowCategories(r).includes(c)).length;
  const inCat = cat === 'all' ? rows : rows.filter((r) => rowCategories(r).includes(cat));
  const shown = showAll ? inCat : inCat.slice(0, NEEDS_ACTION_TOP);

  const keyOf = (row: ShopRow) => `${row.storeId ?? 'u' + row.userId}`;

  const send = async () => {
    if (!dialog) return;
    const key = dialog.key;
    setRemind((p) => ({ ...p, [key]: { ...p[key], busy: true, msg: undefined } }));
    const payload = { subject: dialog.subject.trim(), message: dialog.message.trim() };
    const req = dialog.storeId != null ? adminApi.remindOwner(dialog.storeId, payload) : adminApi.remindSignup(dialog.userId!, payload);
    setDialog(null);
    try {
      const res = await req;
      setRemind((p) => ({ ...p, [key]: { at: res.remindedAt, busy: false, msg: res.emailSent ? 'Reminder emailed.' : 'Recorded (email not configured here).' } }));
    } catch (e) {
      setRemind((p) => ({ ...p, [key]: { ...p[key], busy: false, msg: e instanceof ApiError ? e.message : 'Could not send the reminder.' } }));
    }
  };
  const openPreview = (row: ShopRow) => setDialog(row.storeId != null
    ? { key: keyOf(row), storeId: row.storeId, userId: null, subject: S.needsAction.reminderSubject.replace('{name}', row.name), message: S.needsAction.reminderBody.replace('{name}', row.name) }
    : { key: keyOf(row), storeId: null, userId: row.userId, subject: S.needsAction.signupSubject, message: S.needsAction.signupBody.replace('{name}', row.name) });
  const openWhatsapp = (name: string, phone: string) => {
    const url = waLink(phone, `Hi! A quick reminder from ManyOrder about your shop ${name}: open it to keep things moving and take orders.`);
    if (url) window.open(url, '_blank', 'noopener');
  };
  const copyEmail = (key: string, email: string) => {
    navigator.clipboard?.writeText(email).catch(() => {});
    setCopied(key); setTimeout(() => setCopied((c) => (c === key ? null : c)), 1500);
  };

  return (
    <Panel title={S.needsAction.title}>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 12 }}>
        {CATEGORY_ORDER.map((c) => {
          const on = cat === c;
          return (
            <button key={c} type="button" aria-pressed={on} onClick={() => { setCat(c); setShowAll(false); }}
              style={{ padding: '5px 10px', borderRadius: 999, fontSize: 12, fontWeight: 600, cursor: 'pointer',
                border: on ? '1px solid var(--primary-solid)' : '1px solid var(--border-subtle)',
                background: on ? 'var(--primary-solid)' : 'var(--bg-card)', color: on ? 'white' : 'var(--text-secondary)' }}>
              {S.needsAction.categories[c]} ({counts[c] ?? 0})
            </button>
          );
        })}
      </div>
      {inCat.length === 0 ? <div className="text-small" style={{ color: 'var(--text-secondary)' }}>{S.needsAction.none}</div> : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {shown.map((row, i) => {
            const key = keyOf(row);
            const local = remind[key];
            const remindedAt = local?.at ?? row.lastRemindedAt;
            const tags = problemTags(row);
            const canRemind = canRemindRow(row);
            return (
              <div key={key} style={{ borderTop: i === 0 ? 'none' : '1px solid var(--border-subtle)', paddingTop: i === 0 ? 0 : 8 }}>
                <div style={{ fontSize: ADMIN_FONT.body, display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                  <span style={{ fontWeight: row.storeId != null ? 600 : 400 }}>{row.storeId != null ? row.name : S.needsAction.signedUpNoStore.replace('{name}', row.name)}</span>
                  {tags.map((tg) => <span key={tg} className="text-xs" style={{ background: 'var(--bg-card-subtle, #f3f4f6)', border: '1px solid var(--border-subtle)', borderRadius: 999, padding: '1px 8px', color: 'var(--text-secondary)' }}>{tg}</span>)}
                </div>
                <div className="text-xs" style={{ color: 'var(--text-secondary)', display: 'flex', gap: 10, alignItems: 'baseline', flexWrap: 'wrap', marginTop: 2 }}>
                  <span>{rowAction(row)}</span>
                  {row.storeId == null && row.ownerEmail && (
                    <>
                      <span style={{ color: 'var(--text-muted)' }}>{row.ownerEmail}</span>
                      <button type="button" onClick={() => copyEmail(key, row.ownerEmail!)} style={{ ...linkBtn, fontSize: ADMIN_FONT.caption }}>{copied === key ? S.needsAction.copied : S.needsAction.copyEmail}</button>
                      {row.ownerEmailVerified !== true && <span style={{ color: 'var(--text-muted)' }}>{S.needsAction.unverified}</span>}
                    </>
                  )}
                  {row.storeId != null && <button type="button" onClick={() => onOpenStore(row.storeId!)} style={{ ...linkBtn, fontSize: ADMIN_FONT.caption }}>Open shop</button>}
                  {canRemind && row.ownerEmail && (
                    <button type="button" disabled={local?.busy} onClick={() => openPreview(row)} style={{ ...linkBtn, fontSize: ADMIN_FONT.caption }}>{local?.busy ? 'Sending…' : 'Email reminder'}</button>
                  )}
                  {canRemind && row.ownerPhone && (
                    <button type="button" onClick={() => openWhatsapp(row.name, row.ownerPhone!)} style={{ ...linkBtn, fontSize: ADMIN_FONT.caption }}>WhatsApp reminder</button>
                  )}
                  {remindedAt && <span style={{ color: 'var(--text-muted)' }}>{remindedAgo(remindedAt)}</span>}
                  {local?.msg && <span style={{ color: 'var(--text-muted)' }}>{local.msg}</span>}
                </div>
              </div>
            );
          })}
          {inCat.length > NEEDS_ACTION_TOP && (
            <button type="button" onClick={() => setShowAll((v) => !v)} style={{ ...linkBtn, fontSize: ADMIN_FONT.caption, alignSelf: 'flex-start' }}>
              {showAll ? S.needsAction.showLess : `${S.needsAction.showAll} (${inCat.length})`}
            </button>
          )}
        </div>
      )}
      {dialog && <ReminderDialog dialog={dialog} onChange={setDialog} onSend={send} onCancel={() => setDialog(null)} />}
    </Panel>
  );
}

function ReminderDialog({ dialog, onChange, onSend, onCancel }: {
  dialog: { key: string; storeId: number | null; userId: number | null; subject: string; message: string };
  onChange: (d: { key: string; storeId: number | null; userId: number | null; subject: string; message: string }) => void;
  onSend: () => void; onCancel: () => void;
}) {
  return (
    <div role="dialog" aria-modal="true" aria-label={S.needsAction.reminderTitle} onClick={onCancel}
      style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.45)', zIndex: 1200, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}>
      <div onClick={(e) => e.stopPropagation()} style={{ width: '100%', maxWidth: 480, background: 'var(--bg-card)', borderRadius: 'var(--radius-medium)', padding: 20, display: 'flex', flexDirection: 'column', gap: 12 }}>
        <h3 style={{ fontSize: ADMIN_FONT.heading, fontWeight: 700, margin: 0 }}>{S.needsAction.reminderTitle}</h3>
        <label className="text-xs" style={{ color: 'var(--text-secondary)', fontWeight: 600 }}>
          {S.needsAction.reminderSubjectLabel}
          <input value={dialog.subject} maxLength={150} onChange={(e) => onChange({ ...dialog, subject: e.target.value })}
            style={{ display: 'block', width: '100%', marginTop: 4, padding: '8px 10px', borderRadius: 'var(--radius-field)', border: '1px solid var(--border-strong)', fontSize: ADMIN_FONT.body }} />
        </label>
        <label className="text-xs" style={{ color: 'var(--text-secondary)', fontWeight: 600 }}>
          {S.needsAction.reminderMessageLabel}
          <textarea value={dialog.message} maxLength={2000} rows={7} onChange={(e) => onChange({ ...dialog, message: e.target.value })}
            style={{ display: 'block', width: '100%', marginTop: 4, padding: '8px 10px', borderRadius: 'var(--radius-field)', border: '1px solid var(--border-strong)', fontSize: ADMIN_FONT.body, resize: 'vertical', fontFamily: 'inherit' }} />
        </label>
        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
          <button type="button" onClick={onCancel} style={{ padding: '8px 16px', borderRadius: 'var(--radius-field)', border: '1px solid var(--border-subtle)', background: 'var(--bg-card)', cursor: 'pointer', fontWeight: 600 }}>{S.needsAction.reminderCancel}</button>
          <button type="button" onClick={onSend} disabled={!dialog.subject.trim() || !dialog.message.trim()}
            style={{ padding: '8px 16px', borderRadius: 'var(--radius-field)', border: 'none', background: 'var(--primary-solid)', color: 'white', cursor: 'pointer', fontWeight: 700, opacity: (!dialog.subject.trim() || !dialog.message.trim()) ? 0.6 : 1 }}>{S.needsAction.reminderSend}</button>
        </div>
      </div>
    </div>
  );
}

function DropOff({ steps }: { steps: AdminDashboardDropStep[] }) {
  const [open, setOpen] = useState<string | null>(null);
  const max = Math.max(1, ...steps.map((s) => s.count));
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      {steps.map((s, idx) => {
        const prev = idx > 0 ? steps[idx - 1].count : null;
        const dropped = prev != null ? prev - s.count : 0;
        const expanded = open === s.step;
        return (
          <div key={s.step}>
            <button type="button" onClick={() => setOpen(expanded ? null : s.step)}
              style={{ width: '100%', background: 'none', border: 'none', padding: 0, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 12, textAlign: 'left' }}>
              <span className="text-small" style={{ width: 130, color: 'var(--text-secondary)' }}>{S.dropOff.steps[s.step] ?? s.step}</span>
              <span style={{ flex: 1, height: 18, background: 'var(--border-subtle)', borderRadius: 4, overflow: 'hidden' }}>
                <span style={{ display: 'block', width: `${(s.count / max) * 100}%`, height: '100%', background: 'var(--primary-solid)' }} />
              </span>
              <span className="text-small" style={{ width: 150, textAlign: 'right' }}>{s.count}{prev != null && dropped > 0 ? <span style={{ color: 'var(--text-muted)' }}> · {dropped} {S.dropOff.dropped}</span> : null}</span>
            </button>
            {expanded && (
              <div style={{ margin: '6px 0 6px 142px', display: 'flex', flexDirection: 'column', gap: 4 }}>
                {s.stuck.length === 0 ? <span className="text-xs" style={{ color: 'var(--text-muted)' }}>{S.dropOff.stuckEmpty}</span>
                  : s.stuck.map((e) => <span key={`${e.kind}${e.id}`} className="text-small" style={{ color: 'var(--text-secondary)' }}>{e.name}</span>)}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

function RecentActions({ actions, onOpenActivity }: { actions: AdminAuditLogEntry[]; onOpenActivity?: () => void }) {
  const idsByName = new Map<string, Set<number>>();
  for (const a of actions) {
    const name = (a.storeName?.trim()) || (a.targetLabel?.trim()) || '';
    if (name && a.merchantId != null) { if (!idsByName.has(name)) idsByName.set(name, new Set()); idsByName.get(name)!.add(a.merchantId); }
  }
  const shown = actions.slice(0, 5);
  return (
    <div>
      {shown.length === 0 ? <div className="text-small" style={{ color: 'var(--text-muted)' }}>{S.recentActions.none}</div> : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {shown.map((a) => {
            const name = (a.storeName?.trim()) || (a.targetLabel?.trim()) || '';
            const ambiguous = !!name && (idsByName.get(name)?.size ?? 0) > 1;
            const storePart = name ? `${name}${ambiguous && a.merchantId != null ? ` #${a.merchantId}` : ''}` : null;
            return (
              <div key={a.id} style={{ minWidth: 0 }}>
                <div style={{ fontSize: ADMIN_FONT.body }}>{readableAction(a.action)}{storePart ? <span style={{ color: 'var(--text-secondary)' }}> · {storePart}</span> : null}</div>
                <div style={{ fontSize: ADMIN_FONT.caption, color: 'var(--text-muted)' }}>{(a.actorName || 'Platform Admin')} · {formatDateTime(a.createdAt)}</div>
              </div>
            );
          })}
        </div>
      )}
      {onOpenActivity && <button type="button" onClick={onOpenActivity} style={{ ...linkBtn, fontSize: ADMIN_FONT.caption, marginTop: 10 }}>{S.recentActions.viewAll}</button>}
    </div>
  );
}

const linkBtn: React.CSSProperties = {
  background: 'none', border: 'none', padding: 0, color: 'var(--primary-solid)', cursor: 'pointer',
  fontWeight: 600, fontSize: 'inherit', textAlign: 'left',
};

function titleCase(status: string): string {
  return status.split('_').map((w) => w.charAt(0) + w.slice(1).toLowerCase()).join(' ');
}
