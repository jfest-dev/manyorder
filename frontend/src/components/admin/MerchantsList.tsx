import { useEffect, useMemo, useRef, useState } from 'react';
import { SlidersHorizontal } from 'lucide-react';
import { adminApi, AdminMerchantPage, AdminMerchantSummary, ApiError } from '../../lib/api';
import { Select, SelectOption } from '../Select';
import { Table, type TableColumn } from '../Table';
import { SearchField } from '../SearchField';
import { MerchantStatusBadge } from '../StatusBadge';
import { useMediaQuery } from '../../hooks/useMediaQuery';
import { ADMIN_FONT, ADMIN_SIZE, adminText } from './adminTokens';
import { BUSINESS_TYPES } from '../../lib/storeFields';
import { formatMoney } from '../../lib/currency';

const PAGE_SIZE = 20;

const STATUS_OPTIONS = [
  { value: '', label: 'All statuses' },
  { value: 'ACTIVE', label: 'Active' },
  { value: 'SUSPENDED', label: 'Suspended' },
  { value: 'ARCHIVED', label: 'Deleted by owner' },
];
const CURRENCY_OPTIONS = [
  { value: '', label: 'All currencies' },
  { value: 'SGD', label: 'SGD' },
  { value: 'IDR', label: 'IDR' },
];
const SORT_OPTIONS = [
  { value: 'newest', label: 'Newest' },
  { value: 'orders', label: 'Most orders' },
  { value: 'latest', label: 'Latest order' },
  { value: 'name', label: 'Name' },
];
// Sales are per currency (SGD and IDR cannot be compared), so Top sales ranks within one
// currency: it is offered only once a currency is picked, and disabled with a hint until then.
const SORT_SALES_LABEL = 'Top sales';
const SORT_SALES_HINT = 'Top sales (pick a currency first)';

interface Props {
  onView: (m: AdminMerchantSummary) => void;
  onToggleSuspend: (m: AdminMerchantSummary) => void;
  busyId: number | null;
  /** Bump to force a re-fetch (e.g. after a suspend/unsuspend elsewhere). */
  reloadToken: number;
}

/** Admin Merchants screen: server-side search, filters, sort and paging. */
export function MerchantsList({ onView, onToggleSuspend, busyId, reloadToken }: Props) {
  const isMobile = useMediaQuery('(max-width: 767px)');
  const [showFilters, setShowFilters] = useState(false);
  const [searchInput, setSearchInput] = useState('');
  const [q, setQ] = useState('');
  const [status, setStatus] = useState('');
  const [currency, setCurrency] = useState('');
  const [businessType, setBusinessType] = useState('');
  const [sort, setSort] = useState('newest');
  const [page, setPage] = useState(1);
  const [data, setData] = useState<AdminMerchantPage | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [extraTypes, setExtraTypes] = useState<string[]>([]);

  // The filter offers the shared six, then any other values found in stores
  // (legacy types), grouped under an "Other values" header.
  const businessTypeFilterOptions = useMemo<SelectOption[]>(() => {
    const six = BUSINESS_TYPES.map((o) => o.value);
    const others = extraTypes.filter((v) => !six.includes(v));
    const opts: SelectOption[] = [
      { value: '', label: 'All business types' },
      ...BUSINESS_TYPES,
    ];
    if (others.length > 0) {
      opts.push({ value: '__other_header__', label: 'Other values', disabled: true });
      others.forEach((v) => opts.push({ value: v, label: v }));
    }
    return opts;
  }, [extraTypes]);

  // Load the distinct business-type values once, for the filter's "Other values".
  useEffect(() => {
    let cancelled = false;
    adminApi.businessTypes()
      .then((list) => { if (!cancelled) setExtraTypes(list); })
      .catch(() => { /* non-fatal: the filter just shows the shared six */ });
    return () => { cancelled = true; };
  }, []);

  // Debounce the search box so we don't fire a request per keystroke. The first render is
  // skipped: without that, the mount-time run would reset the page to 1 a moment after
  // load, snapping the list back to page 1 if Next was clicked within the debounce window.
  const searchMounted = useRef(false);
  useEffect(() => {
    if (!searchMounted.current) { searchMounted.current = true; return; }
    const id = window.setTimeout(() => { setQ(searchInput.trim()); setPage(1); }, 300);
    return () => window.clearTimeout(id);
  }, [searchInput]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    adminApi.searchMerchants({ q, status, currency, businessType, sort, page, size: PAGE_SIZE })
      .then((d) => { if (!cancelled) setData(d); })
      .catch((e) => { if (!cancelled) setError(e instanceof ApiError ? e.message : 'Could not load merchants'); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [q, status, currency, businessType, sort, page, reloadToken]);

  // Filter/sort changes always return to the first page.
  const onFilter = (set: (v: string) => void) => (v: string) => { set(v); setPage(1); };

  // Top sales ranks within one currency, so it is enabled only when a currency is picked.
  // Clearing the currency while Top sales is selected falls back to Newest.
  const onCurrency = (v: string) => {
    setCurrency(v);
    setPage(1);
    if (!v && sort === 'sales') setSort('newest');
  };
  const sortOptions: SelectOption[] = useMemo(() => [
    ...SORT_OPTIONS,
    { value: 'sales', label: currency ? SORT_SALES_LABEL : SORT_SALES_HINT, disabled: !currency },
  ], [currency]);

  const total = data?.totalElements ?? 0;
  const totalPages = data?.totalPages ?? 1;
  const currentPage = data?.page ?? page;
  const rows = data?.content ?? [];

  const statusTag = (m: AdminMerchantSummary) => (
    <MerchantStatusBadge status={m.status} label={m.status === 'ARCHIVED' ? 'Deleted by owner' : undefined} />
  );
  const merchantActions = (m: AdminMerchantSummary, mobile: boolean) => (
    <div style={{ display: 'flex', gap: mobile ? 8 : 0, alignItems: 'center', justifyContent: 'flex-end' }}>
      <button type="button" onClick={() => onView(m)} aria-label={`View ${m.name}`}
        style={mobile
          ? { flex: 1, minHeight: 44, borderRadius: 'var(--radius-field)', border: '1px solid var(--border-subtle)', background: 'var(--bg-card)', color: 'var(--primary-solid)', fontWeight: 600, cursor: 'pointer' }
          : { marginRight: 12, background: 'none', border: 'none', color: 'var(--primary-solid)', cursor: 'pointer', fontWeight: 600 }}>
        View
      </button>
      <button type="button" onClick={() => onToggleSuspend(m)} disabled={busyId === m.id || m.status === 'ARCHIVED'}
        aria-label={`${m.status === 'SUSPENDED' ? 'Unsuspend' : 'Suspend'} ${m.name}`}
        style={mobile
          ? { flex: 1, minHeight: 44, borderRadius: 'var(--radius-field)', border: '1px solid var(--border-subtle)', background: 'var(--bg-card)', cursor: m.status === 'ARCHIVED' ? 'not-allowed' : 'pointer', color: m.status === 'SUSPENDED' ? '#047857' : '#B91C1C', fontWeight: 600, opacity: busyId === m.id ? 0.5 : 1 }
          : { background: 'none', border: 'none', cursor: m.status === 'ARCHIVED' ? 'not-allowed' : 'pointer', color: m.status === 'SUSPENDED' ? '#047857' : '#B91C1C', fontWeight: 600, opacity: busyId === m.id ? 0.5 : 1 }}>
        {m.status === 'SUSPENDED' ? 'Unsuspend' : 'Suspend'}
      </button>
    </div>
  );

  const columns: TableColumn<AdminMerchantSummary>[] = [
    {
      key: 'store', header: 'Store', cell: (m) => (
        <div>
          <div style={{ fontWeight: 600 }}>{m.name}</div>
          <div className="text-xs" style={{ color: 'var(--text-muted)' }}>/{m.slug}</div>
        </div>
      ),
    },
    { key: 'owner', header: 'Owner', cell: (m) => <span style={{ color: 'var(--text-secondary)' }}>{m.ownerEmail}</span> },
    { key: 'status', header: 'Status', cell: statusTag },
    { key: 'products', header: 'Products', align: 'right', cell: (m) => m.productCount },
    { key: 'orders', header: 'Orders', align: 'right', cell: (m) => m.orderCount },
    { key: 'sales', header: 'Sales', align: 'right', cell: (m) => formatMoney(m.sales, m.currency) },
    { key: 'customers', header: 'Customers', align: 'right', cell: (m) => m.customerCount },
    { key: 'actions', header: '', align: 'right', cell: (m) => merchantActions(m, false) },
  ];

  return (
    <>
      <h2 style={{ ...adminText.heading, margin: '0 0 12px' }}>Merchants</h2>

      <div style={{ marginBottom: 14 }}>
        <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
          <SearchField
            value={searchInput}
            onChange={setSearchInput}
            placeholder="Search merchants"
            ariaLabel="Search merchants"
            style={{ flex: 1, minWidth: 0 }}
          />
          {isMobile && (
            <button type="button" onClick={() => setShowFilters((v) => !v)} aria-expanded={showFilters} aria-label="Filters"
              style={{ display: 'inline-flex', alignItems: 'center', gap: 6, height: ADMIN_SIZE.tapTarget, padding: '0 12px', flexShrink: 0,
                border: '1px solid var(--border-strong)', borderRadius: 'var(--radius-field)', background: 'var(--bg-card)',
                color: 'var(--text-primary)', fontSize: ADMIN_FONT.body, fontWeight: 600, cursor: 'pointer' }}>
              <SlidersHorizontal size={15} /> Filters
            </button>
          )}
        </div>

        {(!isMobile || showFilters) && (
          <div style={{ display: 'flex', flexDirection: isMobile ? 'column' : 'row', flexWrap: 'wrap', gap: 10, marginTop: 10 }}>
            <div style={{ width: isMobile ? 'auto' : 150 }}>
              <Select value={status} onChange={onFilter(setStatus)} options={STATUS_OPTIONS} ariaLabel="Filter by status" height={isMobile ? ADMIN_SIZE.tapTarget : ADMIN_SIZE.controlHeight} />
            </div>
            <div style={{ width: isMobile ? 'auto' : 140 }}>
              <Select value={currency} onChange={onCurrency} options={CURRENCY_OPTIONS} ariaLabel="Filter by currency" height={isMobile ? ADMIN_SIZE.tapTarget : ADMIN_SIZE.controlHeight} />
            </div>
            <div style={{ width: isMobile ? 'auto' : 170 }}>
              <Select value={businessType} onChange={onFilter(setBusinessType)} options={businessTypeFilterOptions} ariaLabel="Filter by business type" height={isMobile ? ADMIN_SIZE.tapTarget : ADMIN_SIZE.controlHeight} />
            </div>
            <div style={{ width: isMobile ? 'auto' : 150 }}>
              <Select value={sort} onChange={onFilter(setSort)} options={sortOptions} ariaLabel="Sort by" height={isMobile ? ADMIN_SIZE.tapTarget : ADMIN_SIZE.controlHeight} />
            </div>
          </div>
        )}
      </div>

      {error ? (
        <p className="text-small" style={{ color: 'var(--error-color)' }}>{error}</p>
      ) : loading && !data ? (
        <p className="text-small" style={{ color: 'var(--text-secondary)' }}>Loading…</p>
      ) : (
        // Keep the current results on screen while a filter, sort or page change refetches,
        // faded rather than blanked, so the list never jumps or empties under the person.
        <div style={{ opacity: loading ? 0.6 : 1, transition: 'opacity 120ms ease' }}>
          <Table
            columns={columns}
            rows={rows}
            getKey={(m) => m.id}
            empty="No stores match your search"
            renderCard={(m) => (
              <>
                <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, alignItems: 'flex-start' }}>
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontWeight: 600, wordBreak: 'break-word' }}>{m.name}</div>
                    <div className="text-xs" style={{ color: 'var(--text-muted)', wordBreak: 'break-all' }}>/{m.slug}</div>
                  </div>
                  {statusTag(m)}
                </div>
                <div className="text-xs" style={{ color: 'var(--text-secondary)', wordBreak: 'break-all', marginTop: 6 }}>{m.ownerEmail}</div>
                <div className="text-xs" style={{ color: 'var(--text-secondary)', marginTop: 6 }}>
                  {m.productCount} products · {m.orderCount} orders · {m.customerCount} customers
                </div>
                <div className="text-xs" style={{ color: 'var(--text-secondary)', marginTop: 2 }}>
                  {formatMoney(m.sales, m.currency)} sales
                </div>
                <div style={{ marginTop: 12 }}>{merchantActions(m, true)}</div>
              </>
            )}
          />

          {total > 0 && (
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, marginTop: 12, flexWrap: 'wrap' }}>
              <span className="text-xs" style={{ color: 'var(--text-secondary)' }}>
                Showing {(currentPage - 1) * PAGE_SIZE + 1} to {Math.min(currentPage * PAGE_SIZE, total)} of {total}
              </span>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <button type="button" onClick={() => setPage((p) => Math.max(1, p - 1))} disabled={currentPage <= 1}
                  style={pagerBtn(currentPage <= 1)}>Prev</button>
                <span className="text-xs" style={{ color: 'var(--text-secondary)' }}>Page {currentPage} of {totalPages}</span>
                <button type="button" onClick={() => setPage((p) => Math.min(totalPages, p + 1))} disabled={currentPage >= totalPages}
                  style={pagerBtn(currentPage >= totalPages)}>Next</button>
              </div>
            </div>
          )}
        </div>
      )}
    </>
  );
}

function pagerBtn(disabled: boolean): React.CSSProperties {
  return {
    padding: '8px 14px', minHeight: 40, borderRadius: 'var(--radius-field)', border: '1px solid var(--border-subtle)',
    background: 'var(--bg-card)', cursor: disabled ? 'not-allowed' : 'pointer', opacity: disabled ? 0.5 : 1,
    fontSize: ADMIN_FONT.body, fontWeight: 600, color: 'var(--text-primary)',
  };
}
