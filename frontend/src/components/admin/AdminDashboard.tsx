import { useEffect, useState, type ReactNode } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Store, PauseCircle, ShieldCheck, Trash2, ShoppingBag, Users, UserRound, UserPlus, LogIn, DollarSign } from 'lucide-react';
import {
  adminApi, ApiError, AdminDashboard as DashboardData, AdminDashboardRange,
  AdminDashboardTrend, AdminMetrics, AdminAuditLogEntry, AdminMerchantSummary,
} from '../../lib/api';
import { formatMoney } from '../../lib/currency';
import { formatDateTime, formatDateTimeCompact } from '../../lib/adminDatetime';
import { HelpPopover } from '../HelpPopover';
import { Table } from '../Table';
import { ADMIN_FONT, adminText } from './adminTokens';
import { ADMIN_STRINGS as S } from './adminStrings';
import { readableAction } from './adminActions';
import { DateRangeControl } from '../DateRangeControl';
import { resolveRange, rangeDatesText, RANGE_PRESET_LABEL, STANDARD_PRESETS, type DateRangeValue, type RangePreset } from '../../lib/dateRange';
import { AdminShopsList } from './AdminShopsList';
import { AdminDeletedList } from './AdminDeletedList';
import { AdminOrdersList } from './AdminOrdersList';
import { AdminCustomersList } from './AdminCustomersList';
import { AdminOwnersList } from './AdminOwnersList';
import { FollowupsCard } from './AdminFollowups';
import { StatCard } from '../StatCard';
import { ChartCard } from '../ChartCard';
import { StatCardSkeleton, ChartCardSkeleton, useSkeletonDelay } from '../Skeleton';

// The four stat-card colours, by meaning (guideline section 7): money and good green,
// counts, orders and owners blue, warnings amber, cancelled and bad red.
const TINT = { green: '#10B981', blue: '#3B82F6', amber: '#D97706', red: '#DC2626' } as const;

/** Short label ("2 Sep") for a 'YYYY-MM-DD' chart day key (SGT dates from the backend). */
function fmtDayKey(key: string): string {
  const [y, m, d] = key.split('-').map(Number);
  if (!y || !m || !d) return key;
  return new Date(y, m - 1, d).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
}

interface Props {
  onOpenStore: (id: number) => void;
  onOpenActivity?: () => void;
  onOpenMerchants?: () => void;
  /** Open the full Follow-ups section, optionally on a given stage. */
  onViewFollowups?: (stage?: string) => void;
  metrics?: AdminMetrics | null;
  recentActions?: AdminAuditLogEntry[];
}

const MAX_DAYS = 366;

// The guideline presets plus All time as the last option. The dashboard backend
// resolves range=all (whole history, no previous period), so no arrows show.
const DASHBOARD_PRESETS: RangePreset[] = [...STANDARD_PRESETS, 'all'];

export function AdminDashboard({ onOpenStore, onOpenActivity, onOpenMerchants, onViewFollowups, metrics, recentActions }: Props) {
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
  // Bumped after a follow-up decision in the card's detail, to refetch the summary so its
  // counts and top-five reflect the change.
  const [followupReload, setFollowupReload] = useState(0);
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
  }, [apiRange, apiFrom, apiTo, valid, followupReload]);

  // Shops data (for the Active shops, Shops and Deleted drill-downs), loaded once. The
  // Orders and Customers lists page themselves from the server, so they do not need it.
  const needsShops = ['active', 'shops', 'deleted', 'suspended', 'protected'].includes(open ?? '');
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

  // First load only: no data yet and no error. A range change refetches but keeps `data`
  // on screen (dimmed), so it shows no skeleton.
  const showSkeleton = useSkeletonDelay(!data && !error);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 24 }}>
      {data && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          {/* The note mentions the date range, a word the shared admin strings ban, so it is an
              inline literal here rather than in adminStrings.ts. */}
          <Panel title={S.summary.title} subtitle="Not affected by the date range">
            <TilesRow r={data.rightNow} metrics={metrics} open={open} onToggle={toggle} />
          </Panel>
          <DrillDown open={open} shops={shops}
            range={apiRange} from={apiFrom} to={apiTo} periodLabel={periodLabel} onOpenStore={onOpenStore} />
        </div>
      )}
      <Dates value={rangeValue} onChange={setRangeValue} customMsg={customMsg} />
      {error ? <p className="text-small" style={{ color: 'var(--error-color)' }}>{error}</p>
        : !data ? (
          // Skeleton in the shape of the real content (stat cards, then the chart card).
          // Nothing for the first 300ms, so a fast load never flashes grey.
          showSkeleton ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 24 }}>
              <div style={TILE_GRID}>
                {Array.from({ length: 4 }).map((_, i) => <StatCardSkeleton key={i} />)}
              </div>
              <ChartCardSkeleton />
            </div>
          ) : null
        )
        : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 24, opacity: loading ? 0.6 : 1 }}>
            <WhatHappened data={data} onOpenStore={onOpenStore} onOpenMerchants={onOpenMerchants} open={open} onToggle={toggle} />
            <ChartCard
              title="Sign-ups and orders"
              periodLabel={periodLabel}
              labels={(data.daily ?? []).map((d) => fmtDayKey(d.date))}
              series={[
                { label: 'Orders', values: (data.daily ?? []).map((d) => d.orders) },
                { label: 'Sign-ups', values: (data.daily ?? []).map((d) => d.signUps) },
              ]}
              ariaLabel={`Sign-ups and orders over time, ${periodLabel.toLowerCase()}. Two lines: orders and sign-ups per day.`}
              note={(data.daily ?? []).length === 0 ? 'Pick a range of 400 days or fewer to see the daily chart.' : undefined}
              emptyLabel="No activity in this period."
            />
            <FollowupsCard summary={data.followups} onOpenStore={onOpenStore}
              onViewAll={(stage) => onViewFollowups?.(stage)}
              onChanged={() => setFollowupReload((n) => n + 1)} />
            <Panel title={S.recentActions.title}><RecentActions actions={recentActions ?? []} onOpenActivity={onOpenActivity} /></Panel>
          </div>
        )}
    </div>
  );
}

function Panel({ title, subtitle, help, children }: { title: string; subtitle?: string; help?: string; children: React.ReactNode }) {
  return (
    <section style={{ border: '1px solid var(--border-subtle)', borderRadius: 'var(--card-radius)', background: 'var(--bg-card)', boxShadow: 'var(--shadow-card)', padding: 'var(--card-padding)' }}>
      <h3 style={{ ...adminText.heading, margin: subtitle ? '0 0 4px' : '0 0 16px', display: 'flex', alignItems: 'center', gap: 6 }}>{title}{help && <HelpPopover text={help} />}</h3>
      {subtitle && <p style={{ margin: '0 0 16px', fontSize: 12, color: 'var(--text-secondary)' }}>{subtitle}</p>}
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

// Every tile row is an equal-width grid with a 16 gap, so tiles line up across rows.
const TILE_GRID: React.CSSProperties = { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: 16 };

/** A clickable stat card that opens a drill-down. The shared StatCard gives it the coloured
 *  icon tile and the merchant look; selected (open) shows the black border. */
function OpenTile({ k, label, n, icon, tint, open, onToggle }: {
  k: string; label: string; n: number; icon: ReactNode; tint: string; open: string | null; onToggle: (k: string) => void;
}) {
  const on = open === k;
  return (
    <StatCard icon={icon} tint={tint} label={label} value={n}
      onClick={() => onToggle(k)} selected={on} ariaExpanded={on} ariaLabel={`${label}: ${n}`} />
  );
}

/** Both tile rows: the live counts, then the four totals. Each opens a drill-down. */
function TilesRow({ r, metrics, open, onToggle }: { r: DashboardData['rightNow']; metrics?: AdminMetrics | null; open: string | null; onToggle: (k: string) => void }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <div style={TILE_GRID}>
        <OpenTile k="active" label={S.rightNow.activeStores} n={r.activeStores} icon={<Store size={20} style={{ color: TINT.green }} />} tint={TINT.green} open={open} onToggle={onToggle} />
        <OpenTile k="suspended" label={S.rightNow.suspendedStores} n={r.suspendedStores} icon={<PauseCircle size={20} style={{ color: TINT.amber }} />} tint={TINT.amber} open={open} onToggle={onToggle} />
        <OpenTile k="protected" label={S.rightNow.protectedStores} n={r.protectedStores} icon={<ShieldCheck size={20} style={{ color: TINT.blue }} />} tint={TINT.blue} open={open} onToggle={onToggle} />
      </div>
      {metrics && (
        <div style={TILE_GRID}>
          <OpenTile k="shops" label={S.totals.merchants} n={metrics.totalMerchants} icon={<Store size={20} style={{ color: TINT.blue }} />} tint={TINT.blue} open={open} onToggle={onToggle} />
          <OpenTile k="deleted" label={S.totals.archived} n={metrics.archivedMerchants} icon={<Trash2 size={20} style={{ color: TINT.red }} />} tint={TINT.red} open={open} onToggle={onToggle} />
          <OpenTile k="ordersAll" label={S.totals.orders} n={metrics.totalOrders} icon={<ShoppingBag size={20} style={{ color: TINT.blue }} />} tint={TINT.blue} open={open} onToggle={onToggle} />
          <OpenTile k="customers" label={S.totals.customers} n={metrics.totalCustomers} icon={<Users size={20} style={{ color: TINT.blue }} />} tint={TINT.blue} open={open} onToggle={onToggle} />
          <OpenTile k="owners" label={S.totals.owners} n={metrics.owners} icon={<UserRound size={20} style={{ color: TINT.blue }} />} tint={TINT.blue} open={open} onToggle={onToggle} />
        </div>
      )}
    </div>
  );
}

/** The expanded drill-down for whichever tile is open. */
function DrillDown({ open, shops, range, from, to, periodLabel, onOpenStore }: {
  open: string | null;
  shops: AdminMerchantSummary[] | null;
  range: AdminDashboardRange; from: string; to: string; periodLabel: string; onOpenStore: (id: number) => void;
}) {
  if (!open) return null;
  const box: React.CSSProperties = { border: '1px solid var(--border-subtle)', borderRadius: 'var(--radius-medium)', background: 'var(--bg-card)', padding: 14 };
  const loading = <div className="text-xs" style={{ color: 'var(--text-muted)' }}>{S.loading}</div>;

  // Active, Shops, Suspended and Protected all open the same shops list, with the matching
  // filter preselected, so the list total always equals the tile's number.
  if (open === 'active' || open === 'shops' || open === 'suspended' || open === 'protected') {
    const chip = open === 'shops' ? 'all' : open;
    // Key by the chip so switching between these tiles re-opens the list on the matching
    // filter (the initial chip is applied on mount), not whichever one was open before.
    return <div style={box}>{shops == null ? loading : <AdminShopsList key={chip} shops={shops} initialChip={chip} onOpenStore={onOpenStore} />}</div>;
  }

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
        <StatCard icon={<ShoppingBag size={20} style={{ color: TINT.blue }} />} tint={TINT.blue}
          label={S.happened.orders} value={h.orders.current}
          {...(onToggle ? { onClick: () => onToggle('orders'), selected: open === 'orders', ariaExpanded: open === 'orders', ariaLabel: `${S.happened.orders}: ${h.orders.current}` } : {})}>
          <Arrow t={h.orders} />
        </StatCard>
        {/* No sales in the range: a plain 0 in the value style, like the other tiles, rather
            than a dash. With sales, the amount per currency is shown, one line each. */}
        <StatCard icon={<DollarSign size={20} style={{ color: TINT.green }} />} tint={TINT.green}
          label={S.happened.sales} help={S.happened.salesHelp}
          value={h.sales.length === 0 ? '0' : h.sales.map((s) => <span key={s.currency} style={{ display: 'block' }}>{formatMoney(s.value, s.currency)}</span>)} />
        <StatCard icon={<UserPlus size={20} style={{ color: TINT.blue }} />} tint={TINT.blue}
          label={S.happened.signUps} value={h.signUps.current}
          {...(onToggle ? { onClick: () => onToggle('signups'), selected: open === 'signups', ariaExpanded: open === 'signups', ariaLabel: `${S.happened.signUps}: ${h.signUps.current}` } : {})}>
          <Arrow t={h.signUps} />
        </StatCard>
        <StatCard icon={<LogIn size={20} style={{ color: TINT.blue }} />} tint={TINT.blue}
          label={S.happened.signIns} help={S.happened.signInsHelp} value={h.signIns.current}>
          <Arrow t={h.signIns} />
        </StatCard>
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
