import { useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Download, Plus, MessageCircle, Copy, Check, DollarSign, ShoppingBag, RotateCcw, XCircle, SlidersHorizontal, X, Wallet } from 'lucide-react';
import { Button } from '../Button';
import { StatCard } from '../StatCard';
import { Table, type TableColumn } from '../Table';
import { SearchField } from '../SearchField';
import { SkeletonBlock } from '../Skeleton';
import { NewOrderPill } from '../NewOrderPill';
import { ORDER_STATUS_STYLES, PAYMENT_STATUS_STYLES } from '../StatusBadge';
import { useMediaQuery } from '../../hooks/useMediaQuery';
import { ordersApi, adminApi, OrderResponse, OrderStatus, PaymentStatus, OrderType } from '../../lib/api';
import { WhatsappRequests } from './WhatsappRequests';
import { formatMoney } from '../../lib/currency';
import { orderSummaryLines, waLink, whatsappStatusLine, whatsappSectionStatusText, whatsappRefundLine, whatsappPaymentDueLine, type WaOrderSection } from '../../lib/whatsapp';
import { computeOrderStats, ordersInDateRange } from '../../lib/orderStats';
import { DateRangeControl } from '../DateRangeControl';
import { resolveRange, RANGE_PRESET_LABEL, type DateRangeValue, type RangePreset } from '../../lib/dateRange';
import { TagChip, tagColor, DEFAULT_TAG_COLOR } from '../TagChip';
import type { Store } from '../../App';
import { useConfirm, useAlert, useConfirmChoice } from '../ConfirmDialog';
import { FilterGroup } from '../orders/FilterControls';
import { RemovableChip } from '../RemovableChip';
import { TagFilterDropdown } from '../TagFilterDropdown';
import { Pager } from '../Pager';
import { tagTally, tagKey, type TagTallyEntry } from '../../lib/tags';
import {
  type OrderFilters, type StatusKey, type PaymentKey, type SourceKey, type FilterChip,
  STATUS_KEYS, PAYMENT_KEYS, TYPE_KEYS, SOURCE_KEYS,
  STATUS_LABEL, PAYMENT_LABEL, TYPE_LABEL, SOURCE_LABEL,
  isNewOrder, sourceOf, matchesFilters, activeFilterCount, filterChips, toggle,
  countForStatus, countForPayment, countForType, countForSource,
} from '../../lib/ordersFilters';

interface OrdersProps {
  store: Store;
  onNavigate: (screen: string) => void;
  initialStatus?: OrderStatus | 'ALL';
  canEdit?: boolean;
  onEditOrder?: (orderId: number) => void;
  /** When set, view THIS merchant's orders via the /admin API (Platform Admin drill-down). */
  adminMerchantId?: number;
  /** View-only: no Add Order, no status change (plain badge), no payment change.
   *  The admin console switches this on; the merchant screen never does. */
  readOnly?: boolean;
  /** Live order stream: each increment asks for one quiet reload (coalesced, no
   *  skeleton). Only ever raised for THIS store. Undefined in the admin drill-down. */
  liveTick?: number;
  /** Refresh the sidebar count (App's refreshUnseenCounts) after an order here
   *  changes status, so the "still waiting" number drops at once when one leaves
   *  PENDING. */
  onOrdersChanged?: () => void;
}

/** Mirrors the server-side state machine for UX; the API remains the enforcer. */
const NEXT_STATUS: Record<OrderStatus, OrderStatus[]> = {
  PENDING: ['CONFIRMED', 'CANCELLED'],
  CONFIRMED: ['PREPARING', 'CANCELLED'],
  PREPARING: ['READY', 'CANCELLED'],
  READY: ['COMPLETED', 'OUT_FOR_DELIVERY', 'CANCELLED'],
  OUT_FOR_DELIVERY: ['DELIVERED', 'CANCELLED'],
  DELIVERED: ['COMPLETED', 'CANCELLED'],
  COMPLETED: [],
  CANCELLED: [],
};

/**
 * The next status buttons for one order, depending on its fulfilment type. A delivery
 * order keeps the full set above. A pickup order has no delivery stage, so it never
 * offers Out for delivery or Delivered; a pickup order already stuck in one of those
 * stages (older data) can still be completed or cancelled, so Completed stays offered.
 * The API is the enforcer; this only shapes what is shown.
 */
function nextStatusesFor(order: OrderResponse): OrderStatus[] {
  const base = NEXT_STATUS[order.status];
  if (order.orderType === 'DELIVERY') return base;
  const filtered = base.filter((s) => s !== 'OUT_FOR_DELIVERY' && s !== 'DELIVERED');
  if (order.status === 'OUT_FOR_DELIVERY' && !filtered.includes('COMPLETED')) {
    return ['COMPLETED', ...filtered];
  }
  return filtered;
}

/** An order the merchant is still working: not yet completed, delivered or cancelled.
 *  Refunding one of these also cancels it (matching the server). */
const ACTIVE_STATUSES = new Set<OrderStatus>(['PENDING', 'CONFIRMED', 'PREPARING', 'READY', 'OUT_FOR_DELIVERY']);

function Badge({ text, bg, fg, border }: { text: string; bg: string; fg: string; border?: string }) {
  return (
    <span
      className="text-xs"
      style={{ background: bg, color: fg, border, padding: '4px 10px', borderRadius: 'var(--radius-pill)', fontWeight: 600, whiteSpace: 'nowrap' }}
    >
      {text}
    </span>
  );
}

/** A money line in the order breakdown (subtotal / delivery / discount). */
function BreakdownRow({ label, value, accent }: { label: string; value: string; accent?: string }) {
  return (
    <div className="text-small" style={{ display: 'flex', justifyContent: 'space-between' }}>
      <span style={{ color: accent || 'var(--text-secondary)' }}>{label}</span>
      <span style={{ color: accent || 'var(--text-primary)', fontWeight: 500 }}>{value}</span>
    </div>
  );
}

/** A labeled detail row (Contact / Fulfilment / Payment / Notes) with a fixed-
 *  width label column, so values line up and read clearly. */
function InfoRow({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div style={{ display: 'flex', gap: '12px', alignItems: 'flex-start' }}>
      <span className="text-xs" style={{ width: '84px', flexShrink: 0, fontWeight: 700, color: 'var(--text-secondary)', letterSpacing: '0.02em', paddingTop: '1px' }}>{label}</span>
      <div className="text-small" style={{ flex: 1, color: 'var(--text-primary)', minWidth: 0 }}>{value}</div>
    </div>
  );
}

/** A tap-to-copy value line: full-width, touch-comfortable target that copies
 *  `text` to the clipboard and briefly confirms with a check. */
function CopyValue({ text, muted = false }: { text: string; muted?: boolean }) {
  const [copied, setCopied] = useState(false);
  const copy = async (e: React.MouseEvent) => {
    e.stopPropagation();
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch { /* clipboard unavailable (older browser / insecure context) */ }
  };
  return (
    <button
      type="button"
      onClick={copy}
      title="Tap to copy"
      style={{
        // flex-start (not center) so the value's first line aligns with the label,
        // matching the other InfoRows; min-height keeps a comfortable touch target.
        display: 'flex', alignItems: 'flex-start', gap: '8px', width: '100%', minHeight: '40px',
        padding: 0, border: 'none', background: 'none', textAlign: 'left', cursor: 'pointer',
        font: 'inherit', color: muted ? 'var(--text-secondary)' : 'var(--text-primary)',
      }}
    >
      <span style={{ flex: 1, minWidth: 0, wordBreak: 'break-word', lineHeight: 1.5 }}>{text}</span>
      <span style={{
        flexShrink: 0, display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
        width: '40px', height: '20px', marginRight: '-8px',
        color: copied ? '#047857' : 'var(--text-muted)',
      }}>
        {copied ? <Check size={16} /> : <Copy size={16} />}
      </span>
    </button>
  );
}

// Time-range scope for the whole screen: the guideline seven presets plus All time
// (the Orders list defaults to all time).
const ORDERS_RANGE_OPTIONS: RangePreset[] = ['today', 'yesterday', '7d', '30d', 'month', 'last_month', 'custom', 'all'];
const ORDERS_PAGE_SIZE = 20;

/** The label for the small channel tag on an order row, keyed by the order's source so
 *  that another channel (for example Instagram) is a one-line addition here. Only the
 *  channels listed get a tag; app and manual orders show none. Nothing beyond the label
 *  is built for other channels yet. */
const SOURCE_TAG_LABEL: Partial<Record<SourceKey, string>> = {
  WHATSAPP: 'WhatsApp',
};

/** A small tag marking the channel an order came from (WhatsApp today). It names only the
 *  channel; the request's reference code is shown in the order detail, not on the row.
 *  Renders nothing for a source that has no tag (a normal app or manual order). */
function OrderSourceTag({ source }: { source: SourceKey }) {
  const label = SOURCE_TAG_LABEL[source];
  if (!label) return null;
  return (
    <span
      title={`From ${label} request`}
      style={{
        display: 'inline-flex', alignItems: 'center', gap: '4px', fontSize: '10px', fontWeight: 700,
        letterSpacing: '0.02em', padding: '2px 8px', borderRadius: '999px',
        background: '#DCFCE7', color: '#15803D', lineHeight: 1.5, whiteSpace: 'nowrap',
      }}
    >
      <MessageCircle size={11} />
      {label}
    </span>
  );
}

/** A loading placeholder in the shape of one phone order card: the same four rows
 *  (number and total, customer, the grey line, the badges) so the list keeps its
 *  height while orders load. */
function OrderCardSkeleton() {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px' }}>
        <SkeletonBlock width={92} height={16} />
        <SkeletonBlock width={56} height={16} />
      </div>
      <SkeletonBlock width="55%" height={14} />
      <SkeletonBlock width="70%" height={12} />
      <div style={{ display: 'flex', gap: '8px' }}>
        <SkeletonBlock width={72} height={20} />
        <SkeletonBlock width={64} height={20} />
      </div>
    </div>
  );
}

interface FilterPanelProps {
  isMobile: boolean;
  onClose: () => void;
  orders: OrderResponse[];
  filters: OrderFilters;
  onToggleStatus: (s: StatusKey) => void;
  onTogglePayment: (p: PaymentKey) => void;
  onToggleType: (t: OrderType) => void;
  onToggleSource: (s: SourceKey) => void;
  tagOptions: TagTallyEntry[];
  onToggleTag: (key: string) => void;
  rangeValue: DateRangeValue;
  onRangeChange: (v: DateRangeValue) => void;
  rangeOptions: RangePreset[];
  onClearAll: () => void;
  resultCount: number;
}

/** The filters panel: labelled groups (Order status, Payment, Type, Source, Date) each
 *  with per-option counts. A plain inline card on desktop; a bottom sheet on phones. */
function FilterPanel(p: FilterPanelProps) {
  const body = (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '18px' }}>
      <FilterGroup title="ORDER STATUS" options={STATUS_KEYS.map((s) => ({
        key: s, label: STATUS_LABEL[s], count: countForStatus(p.orders, p.filters, s),
        active: p.filters.statuses.includes(s), onToggle: () => p.onToggleStatus(s),
      }))} />
      <FilterGroup title="PAYMENT" options={PAYMENT_KEYS.map((pk) => ({
        key: pk, label: PAYMENT_LABEL[pk], count: countForPayment(p.orders, p.filters, pk),
        active: p.filters.payments.includes(pk), onToggle: () => p.onTogglePayment(pk),
      }))} />
      <FilterGroup title="TYPE" options={TYPE_KEYS.map((t) => ({
        key: t, label: TYPE_LABEL[t], count: countForType(p.orders, p.filters, t),
        active: p.filters.types.includes(t), onToggle: () => p.onToggleType(t),
      }))} />
      <FilterGroup title="SOURCE" options={SOURCE_KEYS.map((s) => ({
        key: s, label: SOURCE_LABEL[s], count: countForSource(p.orders, p.filters, s),
        active: p.filters.sources.includes(s), onToggle: () => p.onToggleSource(s),
      }))} />
      {p.tagOptions.length > 0 && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
          <p className="text-xs" style={{ fontWeight: 700, color: 'var(--text-secondary)', letterSpacing: '0.03em', margin: 0 }}>TAG</p>
          <TagFilterDropdown tags={p.tagOptions} selectedKeys={p.filters.tags} onToggle={p.onToggleTag} ariaLabel="Tags filter" />
        </div>
      )}
      <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
        <p className="text-xs" style={{ fontWeight: 700, color: 'var(--text-secondary)', letterSpacing: '0.03em', margin: 0 }}>DATE</p>
        <DateRangeControl value={p.rangeValue} onChange={p.onRangeChange} options={p.rangeOptions} ariaLabel="Date range" />
      </div>
    </div>
  );

  const footer = (
    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '12px', marginTop: '18px' }}>
      <button type="button" onClick={p.onClearAll} className="text-small"
        style={{ background: 'none', border: 'none', color: 'var(--primary-solid)', cursor: 'pointer', fontWeight: 600, padding: 0 }}>
        Clear all
      </button>
      <Button variant="primary" onClick={p.onClose}>Show {p.resultCount} order{p.resultCount === 1 ? '' : 's'}</Button>
    </div>
  );

  if (p.isMobile) {
    return (
      <div role="dialog" aria-modal="true" aria-label="Filters" onClick={p.onClose}
        style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.45)', zIndex: 1200, display: 'flex', alignItems: 'flex-end' }}>
        <div onClick={(e) => e.stopPropagation()} className="orders-filter-sheet"
          style={{ width: '100%', maxHeight: '85vh', overflowY: 'auto', background: 'var(--bg-card)',
            borderTopLeftRadius: 'var(--radius-medium)', borderTopRightRadius: 'var(--radius-medium)', padding: '16px 16px 20px', boxShadow: 'var(--shadow-overlay)' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '16px' }}>
            <h3 style={{ margin: 0, fontSize: '16px', fontWeight: 700 }}>Filters</h3>
            <button type="button" onClick={p.onClose} aria-label="Close filters"
              style={{ display: 'inline-flex', width: '36px', height: '36px', alignItems: 'center', justifyContent: 'center', border: 'none', background: 'var(--bg-card-subtle)', borderRadius: '999px', cursor: 'pointer', color: 'var(--text-secondary)' }}>
              <X size={18} />
            </button>
          </div>
          {body}
          {footer}
        </div>
      </div>
    );
  }

  return (
    <div style={{ border: '1px solid var(--border-strong)', borderRadius: 'var(--card-radius)', background: 'var(--bg-card)', padding: '16px', marginBottom: '16px' }}>
      {body}
      {footer}
    </div>
  );
}

export function Orders({ store, onNavigate, initialStatus = 'ALL', canEdit = false, onEditOrder, adminMerchantId, readOnly = false, liveTick, onOrdersChanged }: OrdersProps) {
  const confirm = useConfirm();
  const choose = useConfirmChoice();
  const notify = useAlert();
  const storeId = Number(store.id);
  const isAdmin = adminMerchantId != null;
  const api = useMemo(() => (isAdmin
    ? adminApi.ordersFor(adminMerchantId!)
    : {
        list: () => ordersApi.list(storeId),
        updateStatus: (orderId: number, status: OrderStatus, opts?: { refund?: boolean; markPaid?: boolean }) =>
          ordersApi.updateStatus(storeId, orderId, status, opts),
        updatePaymentStatus: (orderId: number, paymentStatus: PaymentStatus) => ordersApi.updatePaymentStatus(storeId, orderId, paymentStatus),
      }
  ), [isAdmin, adminMerchantId, storeId]);
  const isDesktop = useMediaQuery('(min-width: 768px)');
  const [orders, setOrders] = useState<OrderResponse[]>([]);
  const [loading, setLoading] = useState(true);
  const [filterPanelOpen, setFilterPanelOpen] = useState(false);

  // The search box, the status/payment/type/source filters and the date range all live
  // in the page address (prefixed query params), so a refresh or Back restores them and
  // a filtered view can be shared by its link. The params are prefixed (oq, ostatus, …)
  // so they never collide with the surrounding app's own routing params.
  const [searchParams, setSearchParams] = useSearchParams();
  const patchParams = (mut: (p: URLSearchParams) => void) =>
    setSearchParams((prev) => { const p = new URLSearchParams(prev); mut(p); return p; }, { replace: true });
  const setParam = (key: string, value: string) => patchParams((p) => { value ? p.set(key, value) : p.delete(key); });
  const setListParam = (key: string, list: string[]) => setParam(key, list.join(','));

  const getList = <T extends string>(key: string, allowed: readonly T[]): T[] =>
    (searchParams.get(key) ?? '').split(',').filter(Boolean).filter((v): v is T => (allowed as readonly string[]).includes(v));

  const query = searchParams.get('oq') ?? '';
  const setQuery = (v: string) => setParam('oq', v);
  const filters: OrderFilters = {
    statuses: getList<StatusKey>('ostatus', STATUS_KEYS),
    payments: getList<PaymentKey>('opay', PAYMENT_KEYS),
    types: getList<OrderType>('otype', TYPE_KEYS),
    sources: getList<SourceKey>('osrc', SOURCE_KEYS),
    // Tags are open ended (any customer tag), so they are not checked against a fixed set;
    // they are kept lower-cased so casing never splits a tag.
    tags: (searchParams.get('otag') ?? '').split(',').map((s) => tagKey(s)).filter(Boolean),
  };
  const range = (searchParams.get('orange') as RangePreset) || 'all';
  const customStart = searchParams.get('ofrom') ?? '';
  const customEnd = searchParams.get('oto') ?? '';
  const rangeValue: DateRangeValue = { preset: range, from: customStart, to: customEnd };
  const setRangeValue = (v: DateRangeValue) => patchParams((p) => {
    p.set('orange', v.preset);
    if (v.preset === 'custom') {
      v.from ? p.set('ofrom', v.from) : p.delete('ofrom');
      v.to ? p.set('oto', v.to) : p.delete('oto');
    } else { p.delete('ofrom'); p.delete('oto'); }
  });
  const clearDate = () => setRangeValue({ preset: 'all', from: '', to: '' });
  const toggleStatus = (s: StatusKey) => setListParam('ostatus', toggle(filters.statuses, s));
  const togglePayment = (p: PaymentKey) => setListParam('opay', toggle(filters.payments, p));
  const toggleType = (t: OrderType) => setListParam('otype', toggle(filters.types, t));
  const toggleSource = (s: SourceKey) => setListParam('osrc', toggle(filters.sources, s));
  const toggleTag = (key: string) => setListParam('otag', toggle(filters.tags, key));
  const removeChip = (chip: FilterChip) => {
    const key = { statuses: 'ostatus', payments: 'opay', types: 'otype', sources: 'osrc' }[chip.group];
    setListParam(key, filters[chip.group].filter((v) => v !== chip.value));
  };
  const dateActive = range !== 'all';
  const clearAll = () => patchParams((p) => { ['oq', 'ostatus', 'opay', 'otype', 'osrc', 'otag', 'orange', 'ofrom', 'oto', 'opage'].forEach((k) => p.delete(k)); });
  const chips = filterChips(filters);
  // The number on the Filters button: one per active status/payment/type/source option,
  // plus one when the date range is narrowed from "all time".
  const filterCount = activeFilterCount(filters) + (dateActive ? 1 : 0);

  // Seed the Status filter from an initial status drill-down (e.g. a dashboard link to
  // Pending), but only on first mount when the address carries no filters of its own.
  const seeded = useMemo(() => { void storeId; return { done: false }; }, [storeId]);
  useEffect(() => {
    if (seeded.done) return;
    seeded.done = true;
    if (initialStatus && initialStatus !== 'ALL' && (searchParams.get('ostatus') ?? '') === '') {
      setListParam('ostatus', [initialStatus]);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Each row toggles its OWN expand/collapse; several can stay open at once, and
  // clicking elsewhere never closes them (same model as the sidebar submenus).
  const [expandedIds, setExpandedIds] = useState<Set<number>>(new Set());
  const [busyOrderId, setBusyOrderId] = useState<number | null>(null);

  const toggleExpanded = (id: number) => {
    setExpandedIds((prev) => {
      const next = new Set(prev);
      next.has(id) ? next.delete(id) : next.add(id);
      return next;
    });
  };

  const load = async () => {
    setLoading(true);
    try {
      setOrders(await api.list());
    } catch (e: any) {
      await notify({ message: e?.message || 'Could not load orders' });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [storeId]);

  // ---- Live updates from the order stream (quiet, never a skeleton) ----
  // A fetched list waiting to be shown because the user has scrolled down; the pill
  // offers it without moving the page. Null when nothing is waiting.
  const [pending, setPending] = useState<{ list: OrderResponse[]; count: number } | null>(null);
  // Latest values read by the stream driven helpers, so they never close over stale state.
  const blockRef = useRef<HTMLDivElement | null>(null);
  const ordersRef = useRef(orders);
  const busyRef = useRef(busyOrderId);
  const pendingRef = useRef(pending);
  useEffect(() => { ordersRef.current = orders; }, [orders]);
  useEffect(() => { busyRef.current = busyOrderId; }, [busyOrderId]);
  useEffect(() => { pendingRef.current = pending; }, [pending]);

  const prefersReducedMotion = () =>
    typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  // The scroll container the list lives in (the app content area), for the "at the
  // top" test and the scroll-to-top. Falls back to the nearest scrollable ancestor.
  const getScrollContainer = (): HTMLElement | null => {
    const block = blockRef.current;
    if (!block) return null;
    const app = block.closest('[data-app-content]') as HTMLElement | null;
    if (app) return app;
    let el: HTMLElement | null = block.parentElement;
    while (el) {
      const oy = getComputedStyle(el).overflowY;
      if ((oy === 'auto' || oy === 'scroll') && el.scrollHeight > el.clientHeight) return el;
      el = el.parentElement;
    }
    return null;
  };

  // Apply a freshly fetched list without disturbing anything on screen. A row that is
  // mid status/payment change keeps its local object. New orders show straight away
  // when the user is at the top; when scrolled down they wait behind the pill.
  const applyFetched = (fetched: OrderResponse[]) => {
    const visible = ordersRef.current;
    const visibleIds = new Set(visible.map((o) => o.id));
    const newCount = fetched.reduce((n, o) => (visibleIds.has(o.id) ? n : n + 1), 0);
    const busyId = busyRef.current;
    const merged = busyId == null
      ? fetched
      : fetched.map((o) => (o.id === busyId ? (visible.find((v) => v.id === busyId) ?? o) : o));

    if (newCount === 0) {
      // Only status/payment changes from another device: swap the data quietly.
      setOrders(merged);
      return;
    }
    const container = getScrollContainer();
    const atTop = !container || container.scrollTop <= 80;
    if (atTop) {
      // New orders appear straight away; the sidebar count already rose from the
      // stream event, and these orders are still PENDING so it does not drop here.
      setOrders(merged);
      setPending(null);
    } else {
      // Keep the visible list exactly as it is (no jump); offer the rest via the pill.
      setPending({ list: merged, count: newCount });
    }
  };

  const applyPending = (scrollToTop: boolean) => {
    const p = pendingRef.current;
    if (!p) return;
    setOrders(p.list);
    setPending(null);
    if (scrollToTop) {
      const c = getScrollContainer();
      if (c && typeof c.scrollTo === 'function') c.scrollTo({ top: 0, behavior: prefersReducedMotion() ? 'auto' : 'smooth' });
    }
  };

  // Quiet reload: no loading flag, no skeleton. Coalesce bursts of events into one
  // reload, and never run two at once. A failed reload keeps the old list.
  const reloadTimer = useRef<number | null>(null);
  const reloadInFlight = useRef(false);
  const reloadQueued = useRef(false);
  const runQuietReload = async () => {
    if (reloadInFlight.current) { reloadQueued.current = true; return; }
    reloadInFlight.current = true;
    try {
      applyFetched(await api.list());
    } catch {
      /* keep the old list; the next event or return will try again */
    } finally {
      reloadInFlight.current = false;
      if (reloadQueued.current) { reloadQueued.current = false; scheduleQuietReload(); }
    }
  };
  const scheduleQuietReload = () => {
    if (reloadTimer.current != null) return; // already within the ~300ms coalescing window
    reloadTimer.current = window.setTimeout(() => {
      reloadTimer.current = null;
      void runQuietReload();
    }, 300);
  };

  // Each live tick (after the first render) asks for one coalesced quiet reload.
  const liveFirst = useRef(true);
  useEffect(() => {
    if (liveFirst.current) { liveFirst.current = false; return; }
    scheduleQuietReload();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [liveTick]);

  // If the user scrolls back to the top while orders are waiting, show them at once.
  useEffect(() => {
    const c = getScrollContainer();
    if (!c) return;
    const onScroll = () => { if (pendingRef.current && c.scrollTop <= 80) applyPending(false); };
    c.addEventListener('scroll', onScroll, { passive: true });
    return () => c.removeEventListener('scroll', onScroll);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => () => { if (reloadTimer.current != null) window.clearTimeout(reloadTimer.current); }, []);

  // Search across every human-visible field: order number (with/without '#'),
  // customer name, phone, product names, the status label (Pending … Cancelled),
  // and payment status (Unpaid / Paid / Refunded). Status is included both
  // as-shown and collapsed, so "out for delivery" and "outfordelivery" both match.
  // The time range scopes the whole screen. The shared control only commits a valid
  // custom range, so the resolved [from, to] is always usable here.
  const { from: rangeFrom, to: rangeTo } = resolveRange(rangeValue);
  const rangedOrders = useMemo(
    () => (range === 'all' ? orders : ordersInDateRange(orders, rangeFrom, rangeTo)),
    [orders, range, rangeFrom, rangeTo],
  );

  // Tag options for the filter dropdown, tallied over the orders in the selected date range,
  // so each count matches what the date range shows (not the whole store).
  const tagOptions = useMemo(() => tagTally(rangedOrders.map((o) => o.customerTags)), [rangedOrders]);
  // The selected tags as removable chips, with the display name and colour from the tally
  // (falling back to the raw key if a tag has since left the ranged set).
  const tagChips = filters.tags.map((key) => {
    const opt = tagOptions.find((o) => tagKey(o.name) === key);
    return { key, name: opt?.name ?? key, color: opt?.color ?? DEFAULT_TAG_COLOR };
  });

  // The merchant list is filtered in the browser (no round-trip per filter). The filter
  // and search pass itself is cheap, measured at about 1 ms over 5,000 generated orders
  // and about 3 ms over 20,000, so the limit is not the matching but rendering every
  // matched row into the table at once. In practice this stays smooth into the low
  // thousands of orders on one store; past that, a store should move to a server-side
  // paged query (as the admin orders list already does) rather than render thousands of
  // rows per keystroke.
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return rangedOrders.filter((o) => {
      if (!matchesFilters(o, filters)) return false;
      if (!q) return true;
      const status = STATUS_LABEL[o.status] || o.status;
      const haystack = [
        String(o.id), `#${o.id}`,
        o.contactName, o.contactPhone,
        status, status.replace(/[\s-]/g, ''),
        o.paymentStatus,
        o.whatsappRef,
        ...o.items.map((i) => i.productName),
      ]
        .filter(Boolean)
        .map((s) => String(s).toLowerCase());
      return haystack.some((h) => h.includes(q));
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rangedOrders, query, searchParams]);

  // Paging, 20 to a page, like Customers. The page lives in the address (opage) so a refresh
  // or Back keeps it; it is cleared (page 1) rather than written as "1". The slice is purely
  // client side, so turning the page never refetches, never blanks the table and never jumps
  // the scroll: the current rows are simply replaced by the next twenty.
  const pageParam = parseInt(searchParams.get('opage') ?? '', 10);
  const page = Number.isFinite(pageParam) && pageParam > 0 ? pageParam : 1;
  const setPage = (n: number) => setParam('opage', n <= 1 ? '' : String(n));
  const totalPages = Math.max(1, Math.ceil(filtered.length / ORDERS_PAGE_SIZE));
  const currentPage = Math.min(page, totalPages);
  const pageItems = useMemo(
    () => filtered.slice((currentPage - 1) * ORDERS_PAGE_SIZE, currentPage * ORDERS_PAGE_SIZE),
    [filtered, currentPage],
  );

  // Reset to page 1 whenever the filters, the search or the date range change (but not when
  // only the page itself changes), so a narrower result never leaves you on a now-empty page.
  const filterSig = JSON.stringify([filters, query, range, customStart, customEnd]);
  const prevFilterSig = useRef(filterSig);
  useEffect(() => {
    if (prevFilterSig.current === filterSig) return;
    prevFilterSig.current = filterSig;
    if ((searchParams.get('opage') ?? '') !== '') setParam('opage', '');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filterSig]);

  const applyUpdated = (updated: OrderResponse) =>
    setOrders((prev) => prev.map((o) => (o.id === updated.id ? updated : o)));

  const changeStatus = async (order: OrderResponse, status: OrderStatus) => {
    let opts: { refund?: boolean; markPaid?: boolean } | undefined;

    if (status === 'CANCELLED') {
      if (order.paymentStatus === 'PAID') {
        // A paid order is already cancelled either way; the only question is the refund.
        // Dismiss (Esc, backdrop or no choice) leaves the order untouched.
        const pick = await choose({
          title: `Cancel order #${order.id}`,
          message: (
            <>
              Also mark as refunded?<br />
              Marking as refunded doesn't send any money. Do it yourself first.
            </>
          ),
          primaryLabel: 'Yes',
          secondaryLabel: 'No',
        });
        if (pick === null) return;
        opts = { refund: pick === 'primary' };
      } else {
        // Cancelling is destructive and can't be undone - confirm before it takes effect.
        const ok = await confirm({
          title: 'Cancel order',
          message: `Cancel order #${order.id}? This can't be undone and the customer's order will be marked cancelled.`,
          confirmLabel: 'Cancel order',
          cancelLabel: 'Keep order',
          tone: 'danger',
        });
        if (!ok) return;
      }
    } else if ((status === 'COMPLETED' || status === 'DELIVERED') && order.paymentStatus === 'UNPAID') {
      // Finishing an unpaid order: ask whether the customer has paid. Dismiss does nothing.
      const pick = await choose({
        title: `Mark order #${order.id} ${STATUS_LABEL[status].toLowerCase()}`,
        message: 'Has the customer paid?',
        primaryLabel: 'Yes, mark as paid',
        secondaryLabel: 'Not yet',
      });
      if (pick === null) return;
      opts = { markPaid: pick === 'primary' };
    } else {
      // Every other forward tap (CONFIRMED, PREPARING, READY, OUT_FOR_DELIVERY, and a
      // paid COMPLETED or DELIVERED) confirms first. Dismiss (Esc, backdrop or X) does nothing.
      const ok = await confirm({
        title: `Update order #${order.id}`,
        message: `Mark order #${order.id} as ${STATUS_LABEL[status]}?`,
        confirmLabel: 'Update',
        cancelLabel: 'Cancel',
      });
      if (!ok) return;
    }

    setBusyOrderId(order.id);
    try {
      applyUpdated(await api.updateStatus(order.id, status, opts));
      // The order left PENDING (or a cancel), so the sidebar "still waiting" count
      // may have dropped: refresh it at once rather than waiting for the poll.
      onOrdersChanged?.();
    } catch (e: any) {
      await notify({ message: e?.message || 'Status update failed' });
    } finally {
      setBusyOrderId(null);
    }
  };

  const changePayment = async (order: OrderResponse, paymentStatus: PaymentStatus) => {
    if (paymentStatus === order.paymentStatus) return;

    // Every payment change confirms first. Dismiss (Esc, backdrop or X) does nothing.
    if (paymentStatus === 'PAID') {
      const ok = await confirm({
        title: `Mark order #${order.id} as paid`,
        message: `Mark order #${order.id} as paid? It will count in revenue.`,
        confirmLabel: 'Mark as paid',
        cancelLabel: 'Cancel',
      });
      if (!ok) return;
    } else if (paymentStatus === 'UNPAID') {
      const ok = await confirm({
        title: `Mark order #${order.id} as unpaid`,
        message: `Mark order #${order.id} as unpaid? It will no longer count in revenue.`,
        confirmLabel: 'Mark as unpaid',
        cancelLabel: 'Cancel',
      });
      if (!ok) return;
    } else {
      // REFUNDED. A refund only applies to a paid order (the server enforces it too).
      if (order.paymentStatus !== 'PAID') return;
      if (ACTIVE_STATUSES.has(order.status)) {
        // Refunding an order the merchant is still working also cancels and restocks it.
        const ok = await confirm({
          title: `Refund order #${order.id}`,
          message: "Refund and cancel this order? This doesn't send any money.",
          confirmLabel: 'Refund and cancel',
          cancelLabel: 'Keep order',
          tone: 'danger',
        });
        if (!ok) return;
      } else {
        // A finished or cancelled order: mark refunded only, status and stock stay as they are.
        const ok = await confirm({
          title: `Refund order #${order.id}`,
          message: "Mark as refunded? This doesn't send any money. Do it yourself first.",
          confirmLabel: 'Mark as refunded',
          cancelLabel: 'Keep as paid',
        });
        if (!ok) return;
      }
    }

    setBusyOrderId(order.id);
    try {
      applyUpdated(await api.updatePaymentStatus(order.id, paymentStatus));
      // A refund on an active order cancels it, so the "still waiting" count may drop.
      onOrdersChanged?.();
    } catch (e: any) {
      await notify({ message: e?.message || 'Payment update failed' });
    } finally {
      setBusyOrderId(null);
    }
  };

  const exportCsv = () => {
    const rows = [
      ['Order', 'Customer', 'Phone', 'Total', 'Payment', 'Status', 'Items', 'Created'],
      ...filtered.map((o) => [
        `#${o.id}`,
        o.contactName || '',
        o.contactPhone || '',
        String(o.totalAmount),
        o.paymentStatus,
        o.status,
        o.items.map((i) => `${i.productName} x${i.quantity}`).join('; '),
        o.createdAt,
      ]),
    ];
    const csv = rows.map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(',')).join('\n');
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = `${store.slug}-orders.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const fmtDate = (iso: string) => new Date(iso).toLocaleString('en-SG', { dateStyle: 'medium', timeStyle: 'short' });

  const fulfilmentLabel = (t: OrderType) => (t === 'DELIVERY' ? 'Delivery' : 'Pickup');

  // One combined WhatsApp message to the customer covering every order in the
  // group. A split checkout is two linked orders sharing an orderGroupId, so a
  // grouped order messages all its siblings as one summary (reusing the shared
  // "one message, sections + combined totals" builder).
  const messageCustomerUrl = (order: OrderResponse): string | null => {
    const group = order.orderGroupId
      ? orders.filter((o) => o.orderGroupId === order.orderGroupId).sort((a, b) => a.id - b.id)
      : [order];
    // A split group at different statuses gets a status word in each section title;
    // a single order or a same-status group keeps today's plain titles.
    const mixed = new Set(group.map((o) => o.status)).size > 1;
    const sections: WaOrderSection[] = group.map((o) => ({
      orderId: o.id,
      label: null,
      title: mixed ? `Order #${o.id} (${whatsappSectionStatusText(o.status, o.orderType)})` : null,
      items: o.items.map((it) => ({ quantity: it.quantity, productName: it.productName, subtotal: it.lineSubtotal, modifiers: it.modifiers, notes: it.notes })),
      subtotal: o.subtotal,
      deliveryFee: o.deliveryFee,
      discountAmount: o.discountAmount,
      totalAmount: o.totalAmount,
    }));
    const combined = {
      subtotal: group.reduce((n, o) => n + o.subtotal, 0),
      deliveryFee: group.reduce((n, o) => n + o.deliveryFee, 0),
      deliveryFeePending: group.some((o) => o.deliveryFeePending),
      isDelivery: order.orderType === 'DELIVERY', // show "Delivery fee: Free" on $0 delivery, matching the panel
      discountAmount: group.reduce((n, o) => n + o.discountAmount, 0),
      discountCode: group.find((o) => o.discountCode)?.discountCode ?? null,
      totalAmount: group.reduce((n, o) => n + o.totalAmount, 0),
    };
    const name = order.contactName || order.customerName || '';
    const numbers = group.map((o) => o.id);
    const paymentStatuses = group.map((o) => o.paymentStatus);
    // A fully refunded group is worded as a refund, ahead of the order status.
    const refundLine = whatsappRefundLine({ storeName: store.name, name, numbers, paymentStatuses });
    // The greeting follows the order status (for a mixed split group, the group header);
    // READY wording uses the fulfilment of the order being messaged.
    const firstLine = refundLine ?? whatsappStatusLine({ status: order.status, storeName: store.name, name, orderType: order.orderType, mixed });
    // A "please pay" line when the whole group is unpaid and the customer has the goods.
    const dueLine = refundLine ? null : whatsappPaymentDueLine({
      statuses: group.map((o) => o.status), paymentStatuses, currency: store.currency, total: combined.totalAmount,
    });
    const lines = [firstLine];
    if (dueLine) lines.push(dueLine);
    lines.push('');
    lines.push(...orderSummaryLines(sections, store.currency, combined));
    lines.push('');
    lines.push(`Fulfilment: ${fulfilmentLabel(order.orderType)}`);
    if (order.orderType === 'DELIVERY' && order.deliveryAddress) lines.push(`Address: ${order.deliveryAddress}`);
    return waLink(order.contactPhone, lines.join('\n'));
  };

  // Summary stats over the orders in the active range (the tab/search filter is
  // applied separately, in the list). Shared with the Dashboard via
  // computeOrderStats so the two can't drift: revenue counts a sale (paid and
  // not cancelled), To collect is money still owed, refunded/cancelled are context.
  const { totalRevenue, refundedAmount, cancelledCount, toCollect } = useMemo(() => computeOrderStats(rangedOrders), [rangedOrders]);

  // ---- Shared cell renderers (used by both the desktop columns and the phone card) ----
  const orderIdCell = (o: OrderResponse) => (
    <span style={{ fontWeight: 600, display: 'inline-flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
      #{o.id}
      {isNewOrder(o) && (
        <span style={{ fontSize: '10px', fontWeight: 700, letterSpacing: '0.02em', padding: '1px 6px', borderRadius: '999px', background: '#DC2626', color: '#FFFFFF', lineHeight: 1.5 }}>New</span>
      )}
      <OrderSourceTag source={sourceOf(o)} />
    </span>
  );
  const customerCell = (o: OrderResponse) => (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
      {o.contactName || o.customerName || '-'}
      {o.customerTags.map((t) => <TagChip key={t.name} tag={t} size="xs" />)}
    </span>
  );
  const fulfilmentCell = (o: OrderResponse) => (
    <span style={{ display: 'inline-block', fontSize: '11px', fontWeight: 600, padding: '2px 9px', borderRadius: '999px',
      background: o.orderType === 'DELIVERY' ? '#EFF6FF' : 'var(--bg-card-subtle)', color: o.orderType === 'DELIVERY' ? '#1D4ED8' : '#4B5563' }}>
      {fulfilmentLabel(o.orderType)}
    </span>
  );
  const totalCell = (o: OrderResponse) => <span style={{ fontWeight: 600 }}>{formatMoney(o.totalAmount, store.currency)}</span>;
  const paymentCell = (o: OrderResponse) => <Badge text={o.paymentStatus} {...PAYMENT_STATUS_STYLES[o.paymentStatus]} />;
  const methodCell = (o: OrderResponse) => <span style={{ color: 'var(--text-secondary)' }}>{o.paymentMethod || '-'}</span>;
  const itemsCell = (o: OrderResponse) => <>{o.items.reduce((n, i) => n + i.quantity, 0)}</>;
  const statusCell = (o: OrderResponse) => <Badge text={STATUS_LABEL[o.status]} {...ORDER_STATUS_STYLES[o.status]} />;
  const dateCell = (o: OrderResponse) => <span style={{ color: 'var(--text-muted)' }}>{fmtDate(o.createdAt)}</span>;

  const orderColumns: TableColumn<OrderResponse>[] = [
    { key: 'order', header: 'Order', cell: orderIdCell },
    { key: 'customer', header: 'Customer', cell: customerCell },
    { key: 'fulfilment', header: 'Fulfilment', cell: fulfilmentCell },
    { key: 'total', header: 'Total', cell: totalCell },
    { key: 'payment', header: 'Payment', cell: paymentCell },
    { key: 'method', header: 'Method', cell: methodCell },
    { key: 'items', header: 'Items', cell: itemsCell },
    { key: 'status', header: 'Status', cell: statusCell },
    { key: 'date', header: 'Date', cell: dateCell, nowrap: true },
  ];

  // Items in an order, as a count: "1 item" / "3 items".
  const itemsText = (o: OrderResponse) => {
    const n = o.items.reduce((sum, i) => sum + i.quantity, 0);
    return `${n} item${n === 1 ? '' : 's'}`;
  };
  // Phone card: four plain rows, no labels, reusing the shared cells and badges.
  const renderOrderCard = (o: OrderResponse) => (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
      {/* 1. Order number with its tags on the left, total in bold on the right. */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px' }}>
        {orderIdCell(o)}
        {totalCell(o)}
      </div>
      {/* 2. Customer name and tag chips, at body size. */}
      <div style={{ fontSize: '14px' }}>{customerCell(o)}</div>
      {/* 3. One grey line: fulfilment word, item count and date, joined with a dot. */}
      <div style={{ fontSize: '12px', color: 'var(--text-muted)' }}>
        {[fulfilmentLabel(o.orderType), itemsText(o), fmtDate(o.createdAt)].join(' · ')}
      </div>
      {/* 4. Status badge, payment badge, then the method as small grey text when set. */}
      <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
        {statusCell(o)}
        {paymentCell(o)}
        {o.paymentMethod && <span style={{ fontSize: '12px', color: 'var(--text-secondary)' }}>{o.paymentMethod}</span>}
      </div>
    </div>
  );

  // The per-order detail panel shown under an expanded row (unchanged content).
  const renderOrderDetail = (o: OrderResponse) => {
    const busy = busyOrderId === o.id;
    const waUrl = messageCustomerUrl(o);
    return (
      <div className="orders-detail">
        {/* Items, money breakdown + labeled details */}
        <div style={{ background: 'var(--bg-card-subtle)', borderRadius: 'var(--radius-medium)', padding: '16px' }}>
          <p className="text-xs" style={{ fontWeight: 700, color: 'var(--text-secondary)', letterSpacing: '0.03em', marginBottom: '10px' }}>ITEMS</p>
          {o.items.length === 0 && <p className="text-small" style={{ color: 'var(--text-muted)' }}>No line items recorded.</p>}
          {o.items.map((i, idx) => (
            <div key={idx} className="text-small" style={{ display: 'flex', justifyContent: 'space-between', gap: '10px', padding: '4px 0' }}>
              <span style={{ color: 'var(--text-primary)', minWidth: 0 }}>
                {i.productName} × {i.quantity}
                {i.modifiers.length > 0 && (
                  <span style={{ display: 'block', color: 'var(--text-muted)', fontSize: '11px', marginTop: '1px' }}>
                    {i.modifiers.map((m) => m.optionName).join(', ')}
                  </span>
                )}
                {i.notes && (
                  <span style={{ display: 'block', color: 'var(--text-muted)', fontSize: '11px', fontStyle: 'italic', marginTop: '1px' }}>“{i.notes}”</span>
                )}
              </span>
              <span style={{ color: 'var(--text-primary)', whiteSpace: 'nowrap' }}>{formatMoney(i.lineSubtotal, store.currency)}</span>
            </div>
          ))}

          <div style={{ borderTop: '1px solid var(--border-subtle)', marginTop: '10px', paddingTop: '10px', display: 'flex', flexDirection: 'column', gap: '4px' }}>
            <BreakdownRow label="Subtotal" value={formatMoney(o.subtotal, store.currency)} />
            {o.deliveryFeePending
              ? <BreakdownRow label="Delivery fee" value="To be confirmed" accent="#B45309" />
              : o.orderType === 'DELIVERY' && (
                  o.deliveryFee > 0
                    ? <BreakdownRow label="Delivery fee" value={formatMoney(o.deliveryFee, store.currency)} />
                    : <BreakdownRow label="Delivery fee" value="Free" accent="#047857" />
                )}
            {o.discountAmount > 0 && (
              <BreakdownRow label={`Discount${o.discountCode ? ` (${o.discountCode})` : ''}`} value={`− ${formatMoney(o.discountAmount, store.currency)}`} accent="#047857" />
            )}
            <div style={{ display: 'flex', justifyContent: 'space-between', paddingTop: '4px', fontWeight: 700, fontSize: '14px', color: 'var(--text-primary)' }}>
              <span>{o.deliveryFeePending ? 'Estimated total' : 'Total'}</span>
              <span>{formatMoney(o.totalAmount, store.currency)}</span>
            </div>
          </div>

          <div style={{ borderTop: '1px solid var(--border-subtle)', marginTop: '14px', paddingTop: '14px', display: 'flex', flexDirection: 'column', gap: '10px' }}>
            <InfoRow label="Contact" value={
              <>
                {(o.contactName || o.customerName)
                  ? <CopyValue text={o.contactName || o.customerName || ''} />
                  : <div>-</div>}
                {o.contactPhone
                  ? <CopyValue text={o.contactPhone} muted />
                  : <div style={{ color: 'var(--text-secondary)' }}>No phone</div>}
                {o.contactEmail && <CopyValue text={o.contactEmail} muted />}
                {o.customerTags.length > 0 && (
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px', marginTop: '2px' }}>
                    {o.customerTags.map((t) => <TagChip key={t.name} tag={t} size="xs" />)}
                  </div>
                )}
              </>
            } />
            {o.orderType === 'DELIVERY' && (
              <InfoRow label="Deliver to" value={
                o.deliveryAddress
                  ? <CopyValue text={o.deliveryAddress} />
                  : <div style={{ color: 'var(--text-secondary)' }}>No address given</div>
              } />
            )}
            {o.paymentReference && (
              <InfoRow label="Payment ref" value={o.paymentReference} />
            )}
            {o.whatsappRef && (
              <InfoRow label="WhatsApp ref" value={<CopyValue text={o.whatsappRef} />} />
            )}
            {o.notes && <InfoRow label="Notes" value={<span style={{ whiteSpace: 'pre-wrap' }}>{o.notes}</span>} />}
          </div>
        </div>

        {/* Actions */}
        <div style={{ background: 'var(--bg-card-subtle)', borderRadius: 'var(--radius-medium)', padding: '16px' }}>
          {waUrl ? (
            <a href={waUrl} target="_blank" rel="noopener noreferrer"
              style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px', height: '40px', borderRadius: 'var(--radius-field)', background: '#25D366', color: 'white', fontSize: '13px', fontWeight: 600, textDecoration: 'none', marginBottom: '16px' }}>
              <MessageCircle size={16} /> Message customer on WhatsApp
            </a>
          ) : (
            <p className="text-xs" style={{ color: 'var(--text-muted)', marginBottom: '16px' }}>
              No phone on file, so we can't message this customer.
            </p>
          )}
          {canEdit && onEditOrder && (
            <div style={{ marginBottom: '16px' }}>
              <Button variant="secondary" onClick={() => onEditOrder(o.id)}>
                Edit Order Details
              </Button>
            </div>
          )}
          <p className="text-xs" style={{ fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '10px' }}>STATUS</p>
          {readOnly ? (
            <div style={{ marginBottom: '16px' }}>
              <Badge text={STATUS_LABEL[o.status]} {...ORDER_STATUS_STYLES[o.status]} />
            </div>
          ) : (
            <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', marginBottom: '16px' }}>
              {nextStatusesFor(o).length === 0 && (
                <p className="text-small" style={{ color: 'var(--text-muted)' }}>Order is {STATUS_LABEL[o.status].toLowerCase()}. No further steps.</p>
              )}
              {nextStatusesFor(o).map((s) => (
                <Button key={s} variant={s === 'CANCELLED' ? 'secondary' : 'primary'} disabled={busy} onClick={() => changeStatus(o, s)}>
                  {s === 'CANCELLED' ? 'Cancel Order' : `Mark ${STATUS_LABEL[s]}`}
                </Button>
              ))}
            </div>
          )}

          <p className="text-xs" style={{ fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '10px' }}>PAYMENT</p>
          {readOnly ? (
            <Badge text={o.paymentStatus} {...PAYMENT_STATUS_STYLES[o.paymentStatus]} />
          ) : (
            <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
              {/* Refunded can only be set on a paid order, so hide it until the order is
                  paid (or already refunded, to show the current state). */}
              {(['UNPAID', 'PAID', 'REFUNDED'] as PaymentStatus[])
                .filter((p) => p !== 'REFUNDED' || o.paymentStatus === 'PAID' || o.paymentStatus === 'REFUNDED')
                .map((p) => (
                <button key={p} disabled={busy} onClick={() => changePayment(o, p)} className="text-xs"
                  style={{ padding: '6px 12px', borderRadius: 'var(--radius-pill)', cursor: 'pointer', fontWeight: 600,
                    border: o.paymentStatus === p ? '2px solid var(--primary-solid)' : '1px solid var(--border-strong)',
                    background: PAYMENT_STATUS_STYLES[p].bg, color: PAYMENT_STATUS_STYLES[p].fg }}>
                  {p}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
    );
  };

  return (
    <div ref={blockRef}>
      {/* WhatsApp requests inbox (leads to follow up), sellers only, not the admin view. */}
      {!readOnly && adminMerchantId == null && <WhatsappRequests store={store} onNavigate={onNavigate} />}
      {/* Header */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '24px' }}>
        <div>
          <h1 style={{ marginBottom: '8px' }}>Orders</h1>
          <p className="text-small" style={{ color: 'var(--text-secondary)' }}>
            Manage and track all customer orders
          </p>
        </div>
        {!readOnly && (
          <Button variant="primary" onClick={() => onNavigate('orders-add')}>
            <Plus size={16} /> Add Order
          </Button>
        )}
      </div>

      {/* Summary stats (same pattern as the Products/Marketing screens). */}
      {!loading && orders.length > 0 && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '16px', marginBottom: '24px' }}>
          <StatCard icon={<DollarSign size={20} style={{ color: '#10B981' }} />} tint="#10B981" label="Total Revenue" value={formatMoney(totalRevenue, store.currency)} />
          <StatCard icon={<Wallet size={20} style={{ color: '#D97706' }} />} tint="#D97706" label="To collect" value={formatMoney(toCollect, store.currency)} />
          <StatCard icon={<ShoppingBag size={20} style={{ color: '#3B82F6' }} />} tint="#3B82F6" label="Total Orders" value={String(rangedOrders.length)}
            note={`${rangedOrders.length - cancelledCount} not cancelled, ${cancelledCount} cancelled`} />
          <StatCard icon={<RotateCcw size={20} style={{ color: '#D97706' }} />} tint="#D97706" label="Refunded" value={formatMoney(refundedAmount, store.currency)} />
          <StatCard icon={<XCircle size={20} style={{ color: '#DC2626' }} />} tint="#DC2626" label="Cancelled" value={String(cancelledCount)} />
        </div>
      )}

      {/* Search + one Filters button (with its active count) + Export. */}
      <div style={{ display: 'flex', gap: '12px', marginBottom: '12px', flexWrap: 'wrap', alignItems: 'center' }}>
        <SearchField
          value={query}
          onChange={setQuery}
          ariaLabel="Search orders"
          placeholder="Search orders"
          style={{ flex: '1 1 320px', minWidth: 240 }}
        />
        <Button
          variant="secondary"
          onClick={() => setFilterPanelOpen((v) => !v)}
          aria-expanded={filterPanelOpen}
          aria-label={`Filters${filterCount > 0 ? `, ${filterCount} active` : ''}`}
        >
          <SlidersHorizontal size={16} /> Filters
          {filterCount > 0 && (
            <span style={{ background: 'var(--primary-solid)', color: 'var(--text-on-dark)', borderRadius: '999px', fontSize: '11px', fontWeight: 700, padding: '1px 7px', lineHeight: 1.6 }}>{filterCount}</span>
          )}
        </Button>
        <Button variant="secondary" onClick={exportCsv}>
          <Download size={16} /> Export
        </Button>
      </div>

      {/* Active filter chips (removable) + Clear all + the result count. */}
      {(chips.length > 0 || tagChips.length > 0 || dateActive || query) && (
        <div style={{ display: 'flex', gap: '8px', marginBottom: '12px', flexWrap: 'wrap', alignItems: 'center' }}>
          {dateActive && (
            <RemovableChip label={`Date: ${RANGE_PRESET_LABEL[range]}`} onRemove={clearDate} />
          )}
          {chips.map((c) => (
            <RemovableChip key={`${c.group}:${c.value}`} label={c.label} onRemove={() => removeChip(c)} />
          ))}
          {tagChips.map((t) => (
            <RemovableChip key={`tag:${t.key}`} removeLabel={`Remove ${t.name} tag`} onRemove={() => toggleTag(t.key)}
              label={<span style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                <span aria-hidden="true" style={{ width: 8, height: 8, borderRadius: 'var(--radius-pill)', background: tagColor(t.color).dot }} />{t.name}
              </span>} />
          ))}
          {query && <RemovableChip label={`“${query}”`} onRemove={() => setQuery('')} />}
          <button type="button" onClick={clearAll} className="text-xs"
            style={{ background: 'none', border: 'none', color: 'var(--primary-solid)', cursor: 'pointer', fontWeight: 600, padding: '4px 6px' }}>
            Clear all
          </button>
        </div>
      )}

      {filterPanelOpen && (
        <FilterPanel
          isMobile={!isDesktop}
          onClose={() => setFilterPanelOpen(false)}
          orders={rangedOrders}
          filters={filters}
          onToggleStatus={toggleStatus}
          onTogglePayment={togglePayment}
          onToggleType={toggleType}
          onToggleSource={toggleSource}
          tagOptions={tagOptions}
          onToggleTag={toggleTag}
          rangeValue={rangeValue}
          onRangeChange={setRangeValue}
          rangeOptions={ORDERS_RANGE_OPTIONS}
          onClearAll={clearAll}
          resultCount={filtered.length}
        />
      )}

      {/* New orders that arrived while scrolled down wait here. A calm, sticky pill
          near the top of the list; tapping it shows them and scrolls to the top. */}
      {pending && (
        <div className="orders-new-pill-wrap" aria-live="polite">
          <NewOrderPill
            label={pending.count === 1 ? '1 new order' : `${pending.count} new orders`}
            onClick={() => applyPending(true)}
          />
        </div>
      )}

      {/* Orders use the shared Table: the same card, header, rows, lines and hover
          as Products and Customers, with an expandable detail row per order. On the
          first load Table shows 5 skeleton rows on desktop and 5 order-shaped card
          skeletons on phones; a refresh keeps the rows already on screen. */}
      <Table
        columns={orderColumns}
        rows={pageItems}
        getKey={(o) => o.id}
        loading={loading}
        renderCardSkeleton={() => <OrderCardSkeleton />}
        empty={
          <p className="text-small" style={{ padding: '32px 20px', color: 'var(--text-secondary)' }}>
            {filterCount > 0 || query ? 'No orders match these filters.' : 'No orders in this range.'}
          </p>
        }
        expandable
        isRowExpanded={(o) => expandedIds.has(o.id)}
        onToggleRow={(o) => toggleExpanded(o.id)}
        rowStyle={(o) => ({ opacity: busyOrderId === o.id ? 0.6 : 1 })}
        renderDetail={renderOrderDetail}
        renderCard={renderOrderCard}
        phoneQuery="(max-width: 1024px)"
        aria-label="Orders"
      />

      {!loading && filtered.length > 0 && (
        <Pager total={filtered.length} noun="order" page={currentPage} totalPages={totalPages} onPageChange={setPage} />
      )}

      <style>{`
        .orders-detail { display: grid; grid-template-columns: 1.5fr 1fr; gap: 20px; padding: 0 20px 20px; }
        @media (max-width: 1024px) {
          .orders-detail { grid-template-columns: minmax(0, 1fr); padding: 0; }
        }
        .orders-new-pill-wrap { position: sticky; top: 8px; z-index: 5; display: flex; justify-content: center; pointer-events: none; margin-bottom: 8px; }
      `}</style>
    </div>
  );
}
