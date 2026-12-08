import { useEffect, useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { useSearchParams } from 'react-router-dom';
import {
  adminApi, ApiError, AdminDashboard as DashboardData, AdminDashboardRange,
  AdminDashboardTrend, AdminDashboardActionItem, AdminDashboardDropStep, AdminDashboardEntity,
  AdminMetrics, AdminAuditLogEntry, AdminMerchantSummary,
} from '../../lib/api';
import { formatMoney } from '../../lib/currency';
import { formatDateTime, formatDateTimeCompact } from '../../lib/adminDatetime';
import { Button } from '../Button';
import { HelpPopover } from '../HelpPopover';
import { Table } from '../Table';
import { ADMIN_FONT, adminText } from './adminTokens';
import { ADMIN_STRINGS as S } from './adminStrings';
import { readableAction } from './adminActions';
import { DateRangeControl } from '../DateRangeControl';
import { resolveRange, rangeDatesText, RANGE_PRESET_LABEL, STANDARD_PRESETS, type DateRangeValue, type RangePreset } from '../../lib/dateRange';
import { waLink } from '../../lib/whatsapp';
import { AdminShopsList } from './AdminShopsList';
import { AdminDeletedList } from './AdminDeletedList';
import { AdminOrdersList } from './AdminOrdersList';
import { AdminCustomersList } from './AdminCustomersList';
import { AdminOwnersList } from './AdminOwnersList';

interface Props {
  onOpenStore: (id: number) => void;
  onOpenActivity?: () => void;
  onOpenMerchants?: () => void;
  metrics?: AdminMetrics | null;
  recentActions?: AdminAuditLogEntry[];
}

const MAX_DAYS = 366;
const NEEDS_ACTION_TOP = 5;

// The guideline presets plus All time as the last option. The dashboard backend
// resolves range=all (whole history, no previous period), so no arrows show.
const DASHBOARD_PRESETS: RangePreset[] = [...STANDARD_PRESETS, 'all'];

export function AdminDashboard({ onOpenStore, onOpenActivity, onOpenMerchants, metrics, recentActions }: Props) {
  const [searchParams, setSearchParams] = useSearchParams();
  // The control offers the guideline presets plus All time. Default stays Today.
  const preset: RangePreset = (DASHBOARD_PRESETS as string[]).includes(searchParams.get('range') ?? '')
    ? (searchParams.get('range') as RangePreset) : 'today';
  const from = searchParams.get('from') || '';
  const to = searchParams.get('to') || '';
  const rangeValue: DateRangeValue = { preset, from, to };
  // Changing the date range is an in-page change, not a new screen: edit the current
  // history entry in place (replace) so Back does not step through every range the person
  // tried, and the page stays exactly where they were instead of jumping to the top.
  const setRangeValue = (v: DateRangeValue) => setSearchParams((prev) => {
    const p = new URLSearchParams(prev); p.set('range', v.preset);
    if (v.preset === 'custom') {
      v.from ? p.set('from', v.from) : p.delete('from');
      v.to ? p.set('to', v.to) : p.delete('to');
    } else { p.delete('from'); p.delete('to'); }
    return p;
  }, { replace: true });
  const [data, setData] = useState<DashboardData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  // One drill-down open at a time, across both tile rows. It lives in the URL (the
  // `open` query param) so each list has its own address: opening a shop from a list
  // and pressing Back returns to that same list, reopened.
  const open = searchParams.get('open');
  const [shops, setShops] = useState<AdminMerchantSummary[] | null>(null);

  const isCustom = preset === 'custom';
  const days = isCustom && from && to ? Math.floor((Date.parse(to + 'T00:00:00Z') - Date.parse(from + 'T00:00:00Z')) / 86400000) + 1 : 0;
  const customMsg = isCustom && from && to && from > to ? S.dates.startAfterEnd : isCustom && days > MAX_DAYS ? S.dates.tooLong : '';
  const valid = !isCustom || (!!from && !!to && from <= to && days <= MAX_DAYS);

  // The dashboard backend has no 'last_month': send it as a custom range of the first
  // and last day of last month (no backend change). Other presets go through directly.
  const resolved = resolveRange(rangeValue);
  const apiRange: AdminDashboardRange = preset === 'last_month' ? 'custom' : (preset as AdminDashboardRange);
  const apiFrom = preset === 'custom' ? from : preset === 'last_month' ? resolved.from : '';
  const apiTo = preset === 'custom' ? to : preset === 'last_month' ? resolved.to : '';
  // A human label for the selected period, for the period Orders list title. A custom range
  // reads as its date span; every other preset uses its name ("Today", "Last 7 days").
  const periodLabel = preset === 'custom'
    ? (rangeDatesText(rangeValue) || RANGE_PRESET_LABEL.custom)
    : RANGE_PRESET_LABEL[preset];

  useEffect(() => {
    if (!valid) return;
    let cancelled = false;
    setLoading(true); setError(null);
    adminApi.dashboard(apiRange === 'custom' ? { range: 'custom', from: apiFrom, to: apiTo } : { range: apiRange })
      .then((d) => { if (!cancelled) { setData(d); setLoading(false); } })
      .catch((e) => { if (!cancelled) { setError(e instanceof ApiError ? e.message : S.loadError); setLoading(false); } });
    return () => { cancelled = true; };
  }, [apiRange, apiFrom, apiTo, valid]);

  // Shops data (for the Active shops, Shops and Deleted drill-downs), loaded once. The
  // Orders and Customers lists page themselves from the server, so they do not need it.
  const needsShops = ['active', 'shops', 'deleted'].includes(open ?? '');
  useEffect(() => {
    if (!needsShops || shops != null) return;
    let cancelled = false;
    adminApi.listMerchants().then((m) => { if (!cancelled) setShops(m); }).catch(() => { if (!cancelled) setShops([]); });
    return () => { cancelled = true; };
  }, [needsShops, shops]);

  // Toggling a drill-down replaces the current history entry (no extra Back step) and
  // keeps the page scroll where it is, so the opened list appears in place below the tiles.
  const toggle = (k: string) => setSearchParams((prev) => {
    const p = new URLSearchParams(prev);
    if (p.get('open') === k) p.delete('open'); else p.set('open', k);
    return p;
  }, { replace: true });

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 24 }}>
      {data && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <TilesRow r={data.rightNow} metrics={metrics} open={open} onToggle={toggle} />
          <DrillDown open={open} r={data.rightNow} shops={shops}
            range={apiRange} from={apiFrom} to={apiTo} periodLabel={periodLabel} onOpenStore={onOpenStore} />
        </div>
      )}
      <Dates value={rangeValue} onChange={setRangeValue} customMsg={customMsg} />
      {error ? <p className="text-small" style={{ color: 'var(--error-color)' }}>{error}</p>
        : !data ? <p className="text-small" style={{ color: 'var(--text-secondary)' }}>{S.loading}</p>
        : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 24, opacity: loading ? 0.6 : 1 }}>
            <WhatHappened data={data} onOpenStore={onOpenStore} onOpenMerchants={onOpenMerchants} open={open} onToggle={toggle} />
            <NeedsAction items={data.needsAction} onOpenStore={onOpenStore} />
            <Panel title={S.dropOff.title} help={S.dropOff.help}><DropOff steps={data.dropOff} /></Panel>
            <Panel title={S.recentActions.title}><RecentActions actions={recentActions ?? []} onOpenActivity={onOpenActivity} /></Panel>
          </div>
        )}
    </div>
  );
}

function Panel({ title, help, children }: { title: string; help?: string; children: React.ReactNode }) {
  return (
    <section style={{ border: '1px solid var(--border-subtle)', borderRadius: 'var(--radius-medium)', background: 'var(--bg-card)', boxShadow: 'var(--shadow-card)', padding: 16 }}>
      <h3 style={{ ...adminText.heading, margin: '0 0 16px', display: 'flex', alignItems: 'center', gap: 6 }}>{title}{help && <HelpPopover text={help} />}</h3>
      {children}
    </section>
  );
}

function Dates({ value, onChange, customMsg }: {
  value: DateRangeValue; onChange: (v: DateRangeValue) => void; customMsg: string;
}) {
  // All time has no date span to show: force the grey date text empty so the trigger
  // reads "All time" and never the resolved 1970 start date the server echoes back.
  const datesText = value.preset === 'all' ? '' : undefined;
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8, alignItems: 'flex-start' }}>
      <DateRangeControl value={value} onChange={onChange} options={DASHBOARD_PRESETS} datesText={datesText} ariaLabel="Date range" />
      {customMsg && <p className="text-small" style={{ color: 'var(--error-color)', margin: 0 }}>{customMsg}</p>}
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

// One tile look for every tile, static or clickable: 1px line, radius 16, padding 16.
const tileBox = (selected: boolean): React.CSSProperties => ({
  border: selected ? '1px solid var(--primary-solid)' : '1px solid var(--border-subtle)',
  borderRadius: 'var(--radius-medium)', background: 'var(--bg-card)', padding: 16,
});
// Every tile row is an equal-width grid with a 16 gap, so tiles line up across rows.
const TILE_GRID: React.CSSProperties = { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: 16 };

function TileLabel({ label, help }: { label: string; help?: string }) {
  return (
    <div className="text-xs" style={{ color: 'var(--text-secondary)', fontWeight: 600, display: 'flex', alignItems: 'center', gap: 6 }}>{label}{help && <HelpPopover text={help} />}</div>
  );
}

/** A static tile: label on top, then its value. */
function Tile({ label, help, children }: { label: string; help?: string; children: React.ReactNode }) {
  return (
    <div style={tileBox(false)}>
      <TileLabel label={label} help={help} />
      <div style={{ marginTop: 8 }}>{children}</div>
    </div>
  );
}

/** The same tile as a clickable button: label on top, then the value, opening a drill-down.
 *  Selected (open) shows the selected border; the look is otherwise identical to a static tile. */
function OpenTile({ k, label, n, open, onToggle }: { k: string; label: string; n: number; open: string | null; onToggle: (k: string) => void }) {
  const on = open === k;
  return (
    <button type="button" aria-expanded={on} aria-label={`${label}: ${n}`} onClick={() => onToggle(k)}
      style={{ ...tileBox(on), textAlign: 'left', cursor: 'pointer', font: 'inherit', width: '100%' }}>
      <TileLabel label={label} />
      <div style={{ ...adminText.metric, marginTop: 8 }}>{n}</div>
    </button>
  );
}

/** Both tile rows: the live counts, then the four totals. Each opens a drill-down. */
function TilesRow({ r, metrics, open, onToggle }: { r: DashboardData['rightNow']; metrics?: AdminMetrics | null; open: string | null; onToggle: (k: string) => void }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <div style={TILE_GRID}>
        <OpenTile k="active" label={S.rightNow.activeStores} n={r.activeStores} open={open} onToggle={onToggle} />
        <OpenTile k="suspended" label={S.rightNow.suspendedStores} n={r.suspendedStores} open={open} onToggle={onToggle} />
        <OpenTile k="protected" label={S.rightNow.protectedStores} n={r.protectedStores} open={open} onToggle={onToggle} />
      </div>
      {metrics && (
        <div style={TILE_GRID}>
          <OpenTile k="shops" label={S.totals.merchants} n={metrics.totalMerchants} open={open} onToggle={onToggle} />
          <OpenTile k="deleted" label={S.totals.archived} n={metrics.archivedMerchants} open={open} onToggle={onToggle} />
          <OpenTile k="ordersAll" label={S.totals.orders} n={metrics.totalOrders} open={open} onToggle={onToggle} />
          <OpenTile k="customers" label={S.totals.customers} n={metrics.totalCustomers} open={open} onToggle={onToggle} />
          <OpenTile k="owners" label={S.totals.owners} n={metrics.owners} open={open} onToggle={onToggle} />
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
      {total > list.length && <div className="text-xs" style={{ color: 'var(--text-muted)', marginTop: 8 }}>+{total - list.length} more</div>}
    </>
  );
}

/** The expanded drill-down for whichever tile is open. */
function DrillDown({ open, r, shops, range, from, to, periodLabel, onOpenStore }: {
  open: string | null; r: DashboardData['rightNow'];
  shops: AdminMerchantSummary[] | null;
  range: AdminDashboardRange; from: string; to: string; periodLabel: string; onOpenStore: (id: number) => void;
}) {
  if (!open) return null;
  const box: React.CSSProperties = { border: '1px solid var(--border-subtle)', borderRadius: 'var(--radius-medium)', background: 'var(--bg-card)', padding: 14 };
  const loading = <div className="text-xs" style={{ color: 'var(--text-muted)' }}>{S.loading}</div>;

  if (open === 'active' || open === 'shops') {
    return <div style={box}>{shops == null ? loading : <AdminShopsList shops={shops} initialChip={open === 'active' ? 'active' : 'all'} onOpenStore={onOpenStore} />}</div>;
  }
  if (open === 'suspended') return <div style={box}><NamesList list={r.suspendedStoreList} total={r.suspendedStores} onOpenStore={onOpenStore} /></div>;
  if (open === 'protected') return <div style={box}><NamesList list={r.protectedStoreList} total={r.protectedStores} onOpenStore={onOpenStore} /></div>;

  if (open === 'deleted') {
    if (shops == null) return <div style={box}>{loading}</div>;
    return <div style={box}><AdminDeletedList shops={shops} /></div>;
  }
  if (open === 'customers') {
    // Shops with their customer counts, paged from the server: never a customer's name or phone.
    return <div style={box}><AdminCustomersList onOpenStore={onOpenStore} /></div>;
  }
  if (open === 'owners') {
    // Merchant accounts, paged from the server: name, email, live-shop count and signup date only.
    return <div style={box}><AdminOwnersList /></div>;
  }
  if (open === 'orders') {
    // The What happened Orders tile: orders for the selected period, titled with that period,
    // so the count matches the tile's period number.
    return <div style={box}><AdminOrdersList range={range} from={from} to={to} title={S.ordersList.titlePeriod(periodLabel)} onOpenStore={onOpenStore} /></div>;
  }
  if (open === 'ordersAll') {
    // The Totals Orders tile: every order ever, so the count matches the all-time total on the
    // tile. It ignores the dashboard date range on purpose.
    return <div style={box}><AdminOrdersList range="all" from="" to="" title={S.ordersList.titleAll} onOpenStore={onOpenStore} /></div>;
  }
  return null;
}

function WhatHappened({ data, onOpenStore, onOpenMerchants, open, onToggle }: { data: DashboardData; onOpenStore: (id: number) => void; onOpenMerchants?: () => void; open?: string | null; onToggle?: (k: string) => void }) {
  const h = data.happened;
  // Show only the five shops with the most sales here; the full list is the Merchants
  // section, reached from the "View all shops" link below the table.
  const topStores = [...h.stores].sort((a, b) => b.sales - a.sales).slice(0, 5);
  return (
    <Panel title={S.happened.title}>
      <div style={TILE_GRID}>
        {onToggle ? (
          <button type="button" aria-expanded={open === 'orders'} aria-label={`${S.happened.orders}: ${h.orders.current}`}
            onClick={() => onToggle('orders')}
            style={{ ...tileBox(open === 'orders'), textAlign: 'left', cursor: 'pointer', font: 'inherit', width: '100%' }}>
            <TileLabel label={S.happened.orders} />
            <div style={{ marginTop: 8 }}><span style={{ ...adminText.metric }}>{h.orders.current}</span><Arrow t={h.orders} /></div>
          </button>
        ) : (
          <Tile label={S.happened.orders}><span style={{ ...adminText.metric }}>{h.orders.current}</span><Arrow t={h.orders} /></Tile>
        )}
        <Tile label={S.happened.sales} help={S.happened.salesHelp}>
          {/* No sales in the range: a plain 0 in the metric style, like the other tiles,
              rather than a dash. With sales, the amount per currency is shown. */}
          {h.sales.length === 0 ? <span style={{ ...adminText.metric }}>0</span>
            : h.sales.map((s) => <div key={s.currency} style={{ fontSize: ADMIN_FONT.body, fontWeight: 700 }}>{formatMoney(s.value, s.currency)}</div>)}
        </Tile>
        {onToggle ? (
          <button type="button" aria-expanded={open === 'signups'} aria-label={`${S.happened.signUps}: ${h.signUps.current}`}
            onClick={() => onToggle('signups')}
            style={{ ...tileBox(open === 'signups'), textAlign: 'left', cursor: 'pointer', font: 'inherit', width: '100%' }}>
            <TileLabel label={S.happened.signUps} />
            <div style={{ marginTop: 8 }}><span style={{ ...adminText.metric }}>{h.signUps.current}</span><Arrow t={h.signUps} /></div>
          </button>
        ) : (
          <Tile label={S.happened.signUps}><span style={{ ...adminText.metric }}>{h.signUps.current}</span><Arrow t={h.signUps} /></Tile>
        )}
        <Tile label={S.happened.signIns} help={S.happened.signInsHelp}><span style={{ ...adminText.metric }}>{h.signIns.current}</span><Arrow t={h.signIns} /></Tile>
      </div>
      {open === 'signups' && (
        <div style={{ border: '1px solid var(--border-subtle)', borderRadius: 'var(--radius-medium)', background: 'var(--bg-card)', padding: 16, marginTop: 12 }}>
          <SignedUpPeople list={h.signedUpList} onOpenStore={onOpenStore} />
        </div>
      )}
      <h4 style={{ ...adminText.heading, margin: '24px 0 12px' }}>{S.happened.storesTitle}</h4>
      <Table
        embedded
        phoneQuery="(max-width: 640px)"
        columns={[
          { key: 'store', header: S.happened.colStore, cell: (s) => <button type="button" onClick={() => onOpenStore(s.id)} style={linkBtn}>{s.name}</button> },
          { key: 'orders', header: S.happened.colOrders, align: 'right', cell: (s) => <>{s.orders}</> },
          { key: 'sales', header: S.happened.colSales, align: 'right', cell: (s) => <>{formatMoney(s.sales, s.currency)}</> },
          { key: 'last', header: S.happened.colLastOrder, nowrap: true, cell: (s) => <span style={{ color: 'var(--text-secondary)' }}>{s.lastOrderAt ? formatDateTimeCompact(s.lastOrderAt) : '-'}</span> },
        ]}
        rows={topStores}
        getKey={(s) => s.id}
        empty={S.happened.noOrders}
        aria-label={S.happened.storesTitle}
        renderCard={(s) => (
          <>
            <button type="button" onClick={() => onOpenStore(s.id)} style={{ ...linkBtn, fontWeight: 700 }}>{s.name}</button>
            <div className="text-xs" style={{ color: 'var(--text-secondary)', marginTop: 2 }}>{s.orders} {S.happened.colOrders.toLowerCase()} · {formatMoney(s.sales, s.currency)} · {s.lastOrderAt ? formatDateTime(s.lastOrderAt) : '-'}</div>
          </>
        )}
      />
      {onOpenMerchants && <button type="button" onClick={onOpenMerchants} style={{ ...linkBtn, fontSize: ADMIN_FONT.caption, marginTop: 12 }}>{S.happened.viewAllShops}</button>}
      <h4 style={{ ...adminText.heading, margin: '24px 0 12px' }}>{S.happened.latestTitle}</h4>
      <Table
        embedded
        hideHeader
        phoneQuery="(max-width: 640px)"
        columns={[
          { key: 'shop', cell: (o) => <button type="button" onClick={() => onOpenStore(o.storeId)} style={linkBtn}>{o.storeName}</button> },
          { key: 'meta', align: 'right', cell: (o) => <span className="text-xs" style={{ color: 'var(--text-secondary)', whiteSpace: 'nowrap' }}>{formatMoney(o.amount, o.currency)} · {titleCase(o.status)} · {formatDateTime(o.at)}</span> },
        ]}
        rows={h.latestOrders}
        getKey={(o) => o.id}
        empty={S.happened.noOrders}
        aria-label={S.happened.latestTitle}
        renderCard={(o) => (
          <>
            <button type="button" onClick={() => onOpenStore(o.storeId)} style={linkBtn}>{o.storeName}</button>
            <div className="text-xs" style={{ color: 'var(--text-secondary)', marginTop: 2 }}>{formatMoney(o.amount, o.currency)} · {titleCase(o.status)} · {formatDateTime(o.at)}</div>
          </>
        )}
      />
    </Panel>
  );
}

/** The drill-down under the clickable "New sign-ups" tile: the newest people who signed up
 *  in the range (capped), each with their email, their first shop (a link that opens it, or
 *  "No shop yet") and the signup date, plus a "+N more" line when the total exceeds the rows. */
function SignedUpPeople({ list, onOpenStore }: { list: DashboardData['happened']['signedUpList']; onOpenStore: (id: number) => void }) {
  if (list.total === 0) {
    return <p className="text-small" style={{ color: 'var(--text-secondary)', margin: 0 }}>{S.happened.signedUpEmpty}</p>;
  }
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      {list.rows.map((p) => (
        <div key={p.userId} style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'baseline', gap: 8 }}>
          <span style={{ fontWeight: 600 }}>{p.name}</span>
          <span className="text-xs" style={{ color: 'var(--text-secondary)' }}>{p.email}</span>
          {p.shopId != null
            ? <button type="button" onClick={() => onOpenStore(p.shopId as number)} style={{ ...linkBtn, fontSize: ADMIN_FONT.caption }}>{p.shopName}</button>
            : <span className="text-xs" style={{ color: 'var(--text-muted)' }}>{S.happened.signedUpNoShop}</span>}
          <span className="text-xs" style={{ color: 'var(--text-muted)', marginLeft: 'auto' }}>{formatDateTime(p.signedUpAt)}</span>
        </div>
      ))}
      {list.total > list.rows.length && (
        <div className="text-xs" style={{ color: 'var(--text-muted)', marginTop: 4 }}>+{list.total - list.rows.length} more</div>
      )}
    </div>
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
        <h3 style={{ ...adminText.heading, margin: 0 }}>{S.needsAction.reminderTitle}</h3>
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
        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
          <Button variant="secondary" onClick={onCancel}>{S.needsAction.reminderCancel}</Button>
          <Button variant="primary" onClick={onSend} disabled={!dialog.subject.trim() || !dialog.message.trim()}>{S.needsAction.reminderSend}</Button>
        </div>
      </div>
    </div>
  );
}

export function DropOff({ steps }: { steps: AdminDashboardDropStep[] }) {
  const [open, setOpen] = useState<string | null>(null);
  // Each bar is the share of all sign-ups (the first step's count) that reached that step,
  // so the bars read as a share of sign-ups, not relative to the tallest step.
  const total = steps.length > 0 ? steps[0].count : 0;
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      {total === 0 ? (
        <p className="text-small" style={{ color: 'var(--text-secondary)', margin: 0 }}>{S.dropOff.empty}</p>
      ) : steps.map((s, idx) => {
        const prev = idx > 0 ? steps[idx - 1].count : null;
        const dropped = prev != null ? prev - s.count : 0;
        // A row expands only when people stopped at this step. A row with nobody stopping
        // is plain text: no chevron, not clickable, and no empty-detail message.
        const expandable = s.stuck.length > 0;
        const expanded = expandable && open === s.step;
        const share = Math.max(0, Math.min(100, (s.count / total) * 100));
        const row = (
          <>
            <span className="text-small" style={{ width: 130, color: 'var(--text-secondary)' }}>{S.dropOff.steps[s.step] ?? s.step}</span>
            <span style={{ flex: 1, height: 8, background: 'var(--bg-card-subtle)', borderRadius: 999, overflow: 'hidden' }}>
              <span style={{ display: 'block', width: `${share}%`, height: '100%', background: 'var(--primary-solid)', borderRadius: 999 }} />
            </span>
            <span className="text-small" style={{ width: 150, textAlign: 'right' }}>{s.count}{prev != null && dropped > 0 ? <span style={{ color: 'var(--text-muted)' }}> · {dropped} {S.dropOff.dropped}</span> : null}</span>
            <span style={{ width: 16, flexShrink: 0, display: 'inline-flex', justifyContent: 'center' }}>
              {expandable && <ChevronDown size={16} aria-hidden style={{ color: 'var(--text-muted)', transform: expanded ? 'rotate(180deg)' : 'rotate(0deg)', transition: 'transform 0.2s ease' }} />}
            </span>
          </>
        );
        return (
          <div key={s.step}>
            {expandable ? (
              <button type="button" aria-expanded={expanded} onClick={() => setOpen(expanded ? null : s.step)}
                style={{ width: '100%', background: 'none', border: 'none', padding: 0, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 12, textAlign: 'left' }}>
                {row}
              </button>
            ) : (
              <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>{row}</div>
            )}
            {expanded && (
              <div style={{ margin: '6px 0 6px 142px', display: 'flex', flexDirection: 'column', gap: 4 }}>
                {s.stuck.map((e) => <span key={`${e.kind}${e.id}`} className="text-small" style={{ color: 'var(--text-secondary)' }}>{e.name}</span>)}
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
  const storePartOf = (a: AdminAuditLogEntry): string | null => {
    const name = (a.storeName?.trim()) || (a.targetLabel?.trim()) || '';
    const ambiguous = !!name && (idsByName.get(name)?.size ?? 0) > 1;
    return name ? `${name}${ambiguous && a.merchantId != null ? ` #${a.merchantId}` : ''}` : null;
  };
  const actionCell = (a: AdminAuditLogEntry) => {
    const sp = storePartOf(a);
    return <span>{readableAction(a.action)}{sp ? <span style={{ color: 'var(--text-secondary)' }}> · {sp}</span> : null}</span>;
  };
  const whenCell = (a: AdminAuditLogEntry) => (
    <span style={{ fontSize: ADMIN_FONT.caption, color: 'var(--text-muted)', whiteSpace: 'nowrap' }}>{(a.actorName || 'Platform Admin')} · {formatDateTime(a.createdAt)}</span>
  );
  return (
    <div>
      {shown.length === 0 ? <div className="text-small" style={{ color: 'var(--text-muted)' }}>{S.recentActions.none}</div> : (
        <Table
          embedded
          hideHeader
          phoneQuery="(max-width: 640px)"
          columns={[
            { key: 'action', cell: actionCell },
            { key: 'when', align: 'right', cell: whenCell },
          ]}
          rows={shown}
          getKey={(a) => a.id}
          aria-label={S.recentActions.title}
          renderCard={(a) => (
            <>
              <div>{actionCell(a)}</div>
              <div style={{ marginTop: 2 }}>{whenCell(a)}</div>
            </>
          )}
        />
      )}
      {onOpenActivity && <button type="button" onClick={onOpenActivity} style={{ ...linkBtn, fontSize: ADMIN_FONT.caption, marginTop: 12 }}>{S.recentActions.viewAll}</button>}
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
