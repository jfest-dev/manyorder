import { useEffect, useMemo, useState } from 'react';
import { TrendingUp, ShoppingCart, DollarSign, RotateCcw, XCircle, Star, ChevronRight, Wallet } from 'lucide-react';
import { Card } from '../Card';
import { StatCard } from '../StatCard';
import { ChartCard } from '../ChartCard';
import { StatCardSkeleton, ChartCardSkeleton, ListCardSkeleton, useSkeletonDelay } from '../Skeleton';
import { ordersApi, adminApi, OrderResponse } from '../../lib/api';
import { formatMoney } from '../../lib/currency';
import { computeOrderStats, ordersInDateRange, topProductsByUnits, dailyRevenueSeries, ordersDateSpan, dayCountInclusive, orderStatusCounts } from '../../lib/orderStats';
import { useMediaQuery } from '../../hooks/useMediaQuery';
import { DateRangeControl } from '../DateRangeControl';
import { resolveRange, formatRange, RANGE_PRESET_LABEL, type DateRangeValue, type RangePreset } from '../../lib/dateRange';
import { ORDER_STATUS_STYLES } from '../StatusBadge';
import type { Store } from '../../App';

interface DashboardProps {
  store: Store;
  onNavigate: (screen: string) => void;
  /** When set, read this store's orders through the admin endpoint (Platform Admin view). */
  adminMerchantId?: number;
}

// The dashboard tiles scope to one shared date range, and the Top products card has
// its own independent one. Both offer the guideline seven presets plus All time (this
// screen has always offered an all-time view).
const DASHBOARD_RANGE_OPTIONS: RangePreset[] = ['today', 'yesterday', '7d', '30d', 'month', 'last_month', 'custom', 'all'];

const STATUS_LABEL: Record<string, string> = {
  PENDING: 'Pending', CONFIRMED: 'Confirmed', PREPARING: 'Preparing', READY: 'Ready',
  OUT_FOR_DELIVERY: 'Out for Delivery', DELIVERED: 'Delivered', COMPLETED: 'Completed', CANCELLED: 'Cancelled',
};

const RECENT_LIMIT = 5;
const TOP_LIMIT = 5;

function fmtDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
}

/** Short label ("2 Sep") for a 'YYYY-MM-DD' chart day key. */
function fmtDayKey(key: string): string {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
}

export function Dashboard({ store, onNavigate, adminMerchantId }: DashboardProps) {
  const storeId = Number(store.id);
  // Admins read a store's orders through /admin; owners through their own endpoint.
  const ordersSource = useMemo(
    () => (adminMerchantId != null ? adminApi.ordersFor(adminMerchantId) : { list: () => ordersApi.list(storeId) }),
    [adminMerchantId, storeId],
  );
  const [orders, setOrders] = useState<OrderResponse[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  // One shared date range for the tiles. Default stays Last 30 days.
  const [rangeValue, setRangeValue] = useState<DateRangeValue>({ preset: '30d', from: '', to: '' });
  // Top products has its own independent date range. Default stays All time.
  const [topRangeValue, setTopRangeValue] = useState<DateRangeValue>({ preset: 'all', from: '', to: '' });

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    ordersSource
      .list()
      .then((res) => { if (!cancelled) setOrders(res); })
      .catch(() => { if (!cancelled) setError('Could not load your dashboard'); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [ordersSource]);

  // The tiles use the shared date range (resolved to concrete calendar dates). Top
  // products has its own separate month/all control. Recent orders is a latest-activity
  // glance, independent of both (always the newest few overall).
  const { from: rangeFrom, to: rangeTo } = resolveRange(rangeValue);
  const windowed = useMemo(
    () => (rangeValue.preset === 'all' ? orders : ordersInDateRange(orders, rangeFrom, rangeTo)),
    [orders, rangeValue.preset, rangeFrom, rangeTo],
  );
  const stats = useMemo(() => computeOrderStats(windowed), [windowed]);

  // The "Sales over time" chart is built from the same windowed orders as the stat cards,
  // using the same fulfilled-revenue rule, so its total can never disagree with the Total
  // Revenue card. For All time the span comes from the orders themselves (there is no fixed
  // date range); a span over 400 days shows a quiet note instead of a crowded chart.
  const isPhone = useMediaQuery('(max-width: 767px)');
  // First load only (loading with nothing on screen yet). A range change filters orders
  // already loaded and never refetches, so it keeps the content and shows no skeleton.
  const showSkeleton = useSkeletonDelay(loading && orders.length === 0);
  const chartSpan = useMemo(
    () => (rangeValue.preset === 'all' ? ordersDateSpan(orders) : (rangeFrom && rangeTo ? { start: rangeFrom, end: rangeTo } : null)),
    [orders, rangeValue.preset, rangeFrom, rangeTo],
  );
  const chartTooLong = chartSpan != null && dayCountInclusive(chartSpan.start, chartSpan.end) > 400;
  const daily = useMemo(
    () => (chartSpan && !chartTooLong ? dailyRevenueSeries(orders, chartSpan.start, chartSpan.end) : []),
    [orders, chartSpan, chartTooLong],
  );
  const statusRows = useMemo(() => orderStatusCounts(windowed), [windowed]);
  const chartPeriodLabel = rangeValue.preset === 'all' ? 'All time'
    : rangeValue.preset === 'custom' ? formatRange(rangeFrom, rangeTo)
    : RANGE_PRESET_LABEL[rangeValue.preset];

  // Top products uses its own date range (resolved to concrete calendar dates),
  // filtered in the browser like the tiles.
  const { from: topFrom, to: topTo } = resolveRange(topRangeValue);
  const topProducts = useMemo(
    () => topProductsByUnits(topRangeValue.preset === 'all' ? orders : ordersInDateRange(orders, topFrom, topTo), TOP_LIMIT),
    [orders, topRangeValue.preset, topFrom, topTo],
  );
  const recent = useMemo(
    () => [...orders]
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
      .slice(0, RECENT_LIMIT),
    [orders],
  );

  const rangeSuffix = rangeValue.preset === 'all' ? 'all time'
    : rangeValue.preset === 'custom' ? `from ${formatRange(rangeFrom, rangeTo)}`
    : RANGE_PRESET_LABEL[rangeValue.preset].toLowerCase();
  const c = store.currency;

  return (
    // No side padding of its own: the shared app frame (AppShell) owns the page
    // side gap, so the dashboard lines up with Orders, Products and the rest.
    <div>
      <div style={{ marginBottom: '20px' }}>
        <h1 style={{ fontSize: '28px', fontWeight: 700, marginBottom: '6px' }}>Overview</h1>
        <p style={{ color: 'var(--text-secondary)' }}>Your store at a glance, {rangeSuffix}.</p>

        {/* The shared date range control sits on its own row under the title, left aligned. */}
        <div style={{ marginTop: '12px' }}>
          <DateRangeControl value={rangeValue} onChange={setRangeValue} options={DASHBOARD_RANGE_OPTIONS} ariaLabel="Date range" />
        </div>
      </div>

      {error ? (
        <Card><div style={{ padding: '32px', textAlign: 'center', color: 'var(--error-color)' }} className="text-small">{error}</div></Card>
      ) : loading && orders.length === 0 ? (
        // Skeleton in the shape of the real content (stat cards, then the chart card beside
        // the small card). Nothing for the first 300ms, so a fast load never flashes grey.
        showSkeleton ? (
          <>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '16px' }}>
              {Array.from({ length: 5 }).map((_, i) => <StatCardSkeleton key={i} />)}
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: isPhone ? '1fr' : '2fr 1fr', gap: '16px', marginTop: '16px' }}>
              <ChartCardSkeleton />
              <ListCardSkeleton />
            </div>
          </>
        ) : null
      ) : (
        <>
          {/* Stat tiles (windowed) */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '16px' }}>
            <StatCard icon={<DollarSign size={20} style={{ color: '#10B981' }} />} tint="#10B981" label="Total Revenue" value={formatMoney(stats.totalRevenue, c)} />
            <StatCard icon={<Wallet size={20} style={{ color: '#D97706' }} />} tint="#D97706" label="To collect" value={formatMoney(stats.toCollect, c)} />
            <StatCard icon={<ShoppingCart size={20} style={{ color: '#3B82F6' }} />} tint="#3B82F6" label="Orders" value={String(stats.totalOrders)}
              note={`${stats.totalOrders - stats.cancelledCount} not cancelled, ${stats.cancelledCount} cancelled`} />
            <StatCard icon={<RotateCcw size={20} style={{ color: '#D97706' }} />} tint="#D97706" label="Refunded" value={formatMoney(stats.refundedAmount, c)} />
            <StatCard icon={<XCircle size={20} style={{ color: '#DC2626' }} />} tint="#DC2626" label="Cancelled" value={String(stats.cancelledCount)} />
          </div>

          {stats.totalOrders === 0 && (
            <p className="text-small" style={{ color: 'var(--text-muted)', marginTop: '12px' }}>
              No orders in this period. Your totals appear here as orders come in.
            </p>
          )}

          {/* Sales over time (two thirds) beside Orders by status (one third); stacks on phones. */}
          <div style={{ display: 'grid', gridTemplateColumns: isPhone ? '1fr' : '2fr 1fr', gap: '16px', marginTop: '16px' }}>
            <ChartCard
              title="Sales over time"
              periodLabel={chartPeriodLabel}
              labels={daily.map((d) => fmtDayKey(d.date))}
              series={[{ label: 'Sales', values: daily.map((d) => d.revenue) }]}
              formatValue={(v) => formatMoney(v, c)}
              ariaLabel={`Sales over time, ${chartPeriodLabel.toLowerCase()}. Daily revenue for each day in the period.`}
              note={chartTooLong ? 'Pick a range of 400 days or fewer to see the daily chart.' : undefined}
              emptyLabel="No sales in this period."
            />
            <Card>
              <div style={{ fontSize: 16, fontWeight: 600, marginBottom: 12 }}>Orders by status</div>
              {statusRows.length === 0 ? (
                <div style={{ color: 'var(--text-muted)', fontSize: 13 }}>No orders in this period.</div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                  {statusRows.map((r) => {
                    const st = ORDER_STATUS_STYLES[r.status];
                    return (
                      <div key={r.status} style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                        <span style={{ width: 8, height: 8, borderRadius: '50%', background: st ? st.fg : 'var(--text-muted)', flexShrink: 0 }} />
                        <span style={{ flex: 1, fontSize: 13 }}>{STATUS_LABEL[r.status] ?? r.status}</span>
                        <span style={{ fontSize: 13, fontWeight: 600 }}>{r.count}</span>
                      </div>
                    );
                  })}
                </div>
              )}
            </Card>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: '16px', marginTop: '16px' }}>
            {/* Top products (windowed) */}
            <Card>
              <div style={{ padding: '20px' }}>
                <div style={{ marginBottom: 14 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                    <Star size={18} />
                    <div style={{ fontSize: 16, fontWeight: 700 }}>Top products</div>
                    <span className="text-xs" style={{ color: 'var(--text-muted)' }}>by units sold</span>
                  </div>
                  {/* The date range control sits on its own row under the card title, left aligned. */}
                  <div style={{ marginTop: 10 }}>
                    <DateRangeControl
                      value={topRangeValue}
                      onChange={setTopRangeValue}
                      options={DASHBOARD_RANGE_OPTIONS}
                      ariaLabel="Top products period"
                    />
                  </div>
                </div>
                {topProducts.length === 0 ? (
                  <div style={{ color: 'var(--text-muted)', fontSize: 13 }}>
                    {topRangeValue.preset === 'all' ? 'No completed sales yet.' : 'No completed sales in this period.'}
                  </div>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                    {topProducts.map((p, i) => (
                      <div key={p.productName} style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                        <span style={{ width: 20, color: 'var(--text-muted)', fontSize: 13, fontWeight: 600 }}>{i + 1}</span>
                        <span style={{ flex: 1, fontSize: 13, fontWeight: 500, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{p.productName}</span>
                        <span className="text-xs" style={{ color: 'var(--text-secondary)', fontWeight: 600 }}>{p.units} sold</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </Card>

            {/* Recent orders (latest activity, not windowed) */}
            <Card>
              <div style={{ padding: '20px' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 14 }}>
                  <TrendingUp size={18} />
                  <div style={{ fontSize: 16, fontWeight: 700 }}>Recent orders</div>
                  {recent.length > 0 && (
                    <button
                      onClick={() => onNavigate('orders-all')}
                      style={{ marginLeft: 'auto', display: 'inline-flex', alignItems: 'center', gap: 2, background: 'none', border: 'none', cursor: 'pointer', color: 'var(--primary-solid)', fontSize: 13, fontWeight: 600 }}
                    >
                      View all <ChevronRight size={14} />
                    </button>
                  )}
                </div>
                {recent.length === 0 ? (
                  <div style={{ color: 'var(--text-muted)', fontSize: 13 }}>
                    No orders yet. New orders show up here as they arrive.
                  </div>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column' }}>
                    {recent.map((o) => {
                      const st = ORDER_STATUS_STYLES[o.status];
                      return (
                        <button
                          key={o.id}
                          onClick={() => onNavigate('orders-all')}
                          style={{ display: 'flex', alignItems: 'center', gap: '12px', padding: '10px 0', border: 'none', borderTop: '1px solid var(--border-subtle)', background: 'none', cursor: 'pointer', textAlign: 'left', width: '100%' }}
                        >
                          <div style={{ minWidth: 0, flex: 1 }}>
                            <div style={{ fontSize: 13, fontWeight: 600 }}>#{o.id}{o.customerName ? ` · ${o.customerName}` : ''}</div>
                            <div className="text-xs" style={{ color: 'var(--text-muted)' }}>{fmtDate(o.createdAt)}</div>
                          </div>
                          <span className="text-xs" style={{ padding: '3px 8px', borderRadius: 'var(--radius-pill)', background: st.bg, color: st.fg, fontWeight: 600, whiteSpace: 'nowrap' }}>
                            {STATUS_LABEL[o.status] ?? o.status}
                          </span>
                          <span style={{ fontSize: 13, fontWeight: 600, whiteSpace: 'nowrap' }}>{formatMoney(o.totalAmount, c)}</span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            </Card>
          </div>
        </>
      )}
    </div>
  );
}
