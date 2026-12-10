import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useSearchParams, useLocation, useNavigationType } from 'react-router-dom';
import { Menu, X } from 'lucide-react';
import { adminApi, AdminMetrics, AdminMerchantSummary, ApiError } from '../../lib/api';
import { useAuth } from '../../context/AuthContext';
import { useMediaQuery } from '../../hooks/useMediaQuery';
import { PAGE_PAD_DESKTOP, PAGE_PAD_PHONE } from '../../lib/layout';
import { useConfirmReason } from '../ConfirmDialog';
import { Button } from '../Button';
import { Toast } from '../Toast';
import { Customers } from '../screens/Customers';
import { ProductsList } from '../screens/ProductsList';
import { Marketing } from '../screens/Marketing';
import { Orders } from '../screens/Orders';
import { Dashboard } from '../screens/Dashboard';
import { StoreDetail } from './StoreDetail';
import { StoreHeader } from './StoreHeader';
import { AdminActivity } from './AdminActivity';
import { AdminOverview } from './AdminOverview';
import { AdminFollowups } from './AdminFollowups';
import { MerchantsList } from './MerchantsList';
import { ADMIN_FONT, ADMIN_SIZE, adminText } from './adminTokens';
import logoImage from '../../assets/manyorder-logo.png';

type Section = 'overview' | 'followups' | 'merchants' | 'activity';
const SECTIONS: Section[] = ['overview', 'followups', 'merchants', 'activity'];
const NAV: { key: Section; label: string }[] = [
  { key: 'overview', label: 'Overview' },
  { key: 'followups', label: 'Follow-ups' },
  { key: 'merchants', label: 'Merchants' },
  { key: 'activity', label: 'Activity' },
];

/** The sidebar/drawer brand block: "Platform Admin" at the top, mirroring where the
 *  merchant sidebar shows its store switcher. */
function SidebarBrand() {
  return (
    <div style={{ padding: '4px 8px 12px', marginBottom: 8, borderBottom: '1px solid var(--border-subtle)' }}>
      <div style={{ ...adminText.heading, color: 'var(--text-primary)' }}>Platform Admin</div>
    </div>
  );
}

/** One left-nav / drawer entry. Shared so the sidebar and the mobile drawer match. */
function navButton(n: { key: Section; label: string }, active: boolean, onClick: () => void) {
  return (
    <button key={n.key} type="button" onClick={onClick} aria-current={active ? 'page' : undefined}
      style={{ textAlign: 'left', padding: '10px 12px', minHeight: ADMIN_SIZE.tapTarget, borderRadius: ADMIN_SIZE.radiusField, border: 'none', cursor: 'pointer',
        fontSize: ADMIN_FONT.body, fontWeight: active ? 700 : 500,
        background: active ? 'var(--bg-card-subtle)' : 'transparent',
        color: active ? 'var(--text-primary)' : 'var(--text-secondary)' }}>
      {n.label}
    </button>
  );
}


/** Platform Admin console: left nav (Overview / Merchants / Activity), with a store
 *  drill-down opened from Merchants. Reached only when the user's role is PLATFORM_ADMIN. */
export function AdminApp() {
  const { logout } = useAuth();
  const confirmReason = useConfirmReason();

  const [metrics, setMetrics] = useState<AdminMetrics | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  // Address-routed: the section, the opened store and its tab live in the URL query
  // string, so the browser Back button returns to the previous admin screen (instead of
  // leaving the app) and any screen can be linked to or copied. The dashboard date range
  // lives in the URL too (handled inside AdminDashboard).
  const [searchParams, setSearchParams] = useSearchParams();
  const section: Section = SECTIONS.includes(searchParams.get('section') as Section)
    ? (searchParams.get('section') as Section) : 'overview';
  // The stage a Follow-ups view was opened on (from a dashboard stage chip), if any.
  const followupStage = searchParams.get('fustage') || undefined;
  const storeId = searchParams.get('store') ? Number(searchParams.get('store')) : null;
  const TABS = ['overview', 'dashboard', 'customers', 'products', 'orders', 'marketing'] as const;
  type Tab = typeof TABS[number];
  const tab: Tab = TABS.includes(searchParams.get('tab') as Tab) ? (searchParams.get('tab') as Tab) : 'overview';

  // The identity of the current screen: its section, the opened store and its tab. Only a
  // change here is a real screen change. Scrolling to the top is gated on this key, never
  // on the history operation, so an in-page change (the date range, a drill-down, any
  // filter) can never jump the page even if it were to push a new history entry.
  const screenKey = `${section}:${storeId ?? ''}:${tab}`;
  const lastScreenKeyRef = useRef(screenKey);

  // The opened store's summary, fetched from the store id in the URL.
  const [selected, setSelected] = useState<AdminMerchantSummary | null>(null);

  // Every admin navigation that pushes a new entry (opening a store, switching section or
  // tab, closing a store) goes through here. We stamp the current scroll position into the
  // entry we are leaving, right before pushing, so Back restores exactly where we were.
  const update = (mut: (p: URLSearchParams) => void) => {
    try { window.history.replaceState({ ...window.history.state, adminScrollY: window.scrollY }, ''); } catch { /* ignore */ }
    setSearchParams((prev) => { const p = new URLSearchParams(prev); mut(p); return p; }, { replace: false });
  };
  const [notice, setNotice] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [merchantsReload, setMerchantsReload] = useState(0);
  const isMobile = useMediaQuery('(max-width: 767px)');
  const [drawerOpen, setDrawerOpen] = useState(false);
  // One shared side gap for the top bar and the page body (24 desktop, 16 phone), so the
  // logo lines up with the sidebar and the Log out button with the right edge of content.
  const pad = isMobile ? PAGE_PAD_PHONE : PAGE_PAD_DESKTOP;

  // Scroll restoration for Back/forward. The admin screens (a dashboard section, a list,
  // a store) are history entries that swap in and out; opening a store unmounts the
  // dashboard, so the browser's own restore fires before the dashboard has reloaded its
  // data and lands at the top. We take manual control: remember each entry's scroll
  // position by its history key, and on Back (POP) re-apply it across a few frames until
  // the async content has grown tall enough to reach it. A real screen change (a different
  // section, store or tab) starts at the top; any other change (an in-page filter, the
  // date range, a drill-down) keeps the same screen key and is left exactly where it was.
  const location = useLocation();
  const navType = useNavigationType();

  useEffect(() => {
    if (!('scrollRestoration' in window.history)) return;
    const previous = window.history.scrollRestoration;
    window.history.scrollRestoration = 'manual';
    return () => { window.history.scrollRestoration = previous; };
  }, []);

  // On Back/forward (POP), re-apply the scroll position that was stamped into this history
  // entry's state when we navigated away from it (see update). The value travels with the
  // exact browser entry, so there is no key bookkeeping and no scroll listener racing a
  // Back-triggered reflow. Re-apply across a few frames (up to ~3s) because the dashboard
  // reloads its data and a reopened drill-down asynchronously, so the page can still be
  // short for several frames after Back. Otherwise (a forward navigation, not Back) scroll
  // to the top only when the screen key actually changed; an in-page change keeps the same
  // key and the page stays put, whatever history operation produced it.
  useLayoutEffect(() => {
    let cancelled = false;
    if (navType === 'POP') {
      const state = window.history.state as { adminScrollY?: number } | null;
      const y = state && typeof state.adminScrollY === 'number' ? state.adminScrollY : 0;
      const start = performance.now();
      const settle = () => {
        if (cancelled) return;
        window.scrollTo(0, y);
        if (Math.abs(window.scrollY - y) > 2 && performance.now() - start < 3000) requestAnimationFrame(settle);
      };
      requestAnimationFrame(settle);
    } else if (screenKey !== lastScreenKeyRef.current) {
      window.scrollTo(0, 0);
    }
    lastScreenKeyRef.current = screenKey;
    return () => { cancelled = true; };
  }, [location.key, navType, screenKey]);
  const tabStripRef = useRef<HTMLDivElement>(null);
  const activeTabRef = useRef<HTMLButtonElement>(null);

  const loadMetrics = () =>
    adminApi.metrics()
      .then((m) => setMetrics(m))
      .catch((e) => setError((prev) => prev ?? (e instanceof ApiError ? e.message : 'Could not load admin data')));

  useEffect(() => {
    setLoading(true);
    adminApi.metrics()
      .then((m) => setMetrics(m))
      .catch((e) => setError(e instanceof ApiError ? e.message : 'Could not load admin data'))
      .finally(() => setLoading(false));
  }, []);

  // Silent background refresh (60s + on focus); keep last good data on failure.
  useEffect(() => {
    const refresh = () => { adminApi.metrics().then((m) => setMetrics(m)).catch(() => { /* keep last good */ }); };
    const id = window.setInterval(refresh, 60_000);
    window.addEventListener('focus', refresh);
    return () => { window.clearInterval(id); window.removeEventListener('focus', refresh); };
  }, []);

  // Keep the active store tab visible in its horizontal strip, but ONLY when the tab
  // changes and ONLY along the horizontal axis. (A render-time scrollIntoView with
  // block:'nearest' also moved the whole page vertically, so any re-render while the
  // user was scrolled down, e.g. after toggling Protect, bounced the page upward.)
  useEffect(() => {
    const strip = tabStripRef.current;
    const btn = activeTabRef.current;
    if (!strip || !btn) return;
    const left = btn.offsetLeft;
    const right = left + btn.offsetWidth;
    if (left < strip.scrollLeft) strip.scrollLeft = left;
    else if (right > strip.scrollLeft + strip.clientWidth) strip.scrollLeft = right - strip.clientWidth;
  }, [tab, selected]);

  const showNotice = (msg: string) => { setNotice(msg); window.setTimeout(() => setNotice(null), 2400); };
  const goSection = (s: Section) => update((p) => { p.set('section', s); p.delete('store'); p.delete('tab'); p.delete('fustage'); });
  // Open the Follow-ups section, optionally on a given stage (from a dashboard stage chip).
  const goFollowups = (stage?: string) => update((p) => {
    p.set('section', 'followups'); p.delete('store'); p.delete('tab');
    if (stage) p.set('fustage', stage); else p.delete('fustage');
  });
  // Open a store drill-down by id (from any Overview link): just set the URL; the effect
  // below loads the summary from it, so Back/forward and copied links all work.
  const openStore = (id: number) => update((p) => { p.set('store', String(id)); p.set('tab', 'overview'); });
  const closeStore = () => update((p) => { p.delete('store'); p.delete('tab'); });
  const goTab = (t: Tab) => update((p) => { p.set('tab', t); });

  // Load the opened store's summary whenever the store id in the URL changes (including
  // via Back/forward). Skipped when the summary is already the one we hold.
  useEffect(() => {
    if (storeId == null) { setSelected(null); return; }
    if (selected?.id === storeId) return;
    let cancelled = false;
    adminApi.getMerchant(storeId)
      .then((m) => { if (!cancelled) setSelected(m); })
      .catch((e) => { if (!cancelled) showNotice(e instanceof ApiError ? e.message : 'Could not open store'); });
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [storeId]);

  // Paint the page grey on the body too, so the console's #FAFAFA fills the whole canvas
  // (short pages, overscroll, safe area) with no #F5F5F5 strip. Removed on unmount.
  useEffect(() => {
    document.body.classList.add('mo-console-bg');
    return () => document.body.classList.remove('mo-console-bg');
  }, []);

  const toggleSuspend = async (m: AdminMerchantSummary) => {
    const suspend = m.status !== 'SUSPENDED';
    const result = await confirmReason({
      title: suspend ? `Suspend ${m.name}?` : `Unsuspend ${m.name}?`,
      message: suspend
        ? 'This hides their storefront and blocks the owner (and staff) from signing in until you lift it. The owner will be emailed with your reason.'
        : 'This restores their storefront and lets the owner sign in again.',
      confirmLabel: suspend ? 'Suspend' : 'Unsuspend',
      tone: suspend ? 'danger' : 'default',
      reasonLabel: 'Reason',
      // Restricting action requires a reason; restoring makes it optional with an email checkbox.
      reasonOptional: !suspend,
      emailOwnerDefault: suspend ? undefined : true,
    });
    if (result == null) return;
    setBusyId(m.id);
    try {
      await (suspend
        ? adminApi.suspend(m.id, result.reason)
        : adminApi.unsuspend(m.id, result.reason, result.emailOwner));
      showNotice(suspend ? `${m.name} suspended.` : `${m.name} unsuspended.`);
      loadMetrics();
      setMerchantsReload((n) => n + 1);
    } catch (e) {
      showNotice(e instanceof ApiError ? e.message : 'Action failed');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="admin-console mo-console" style={{ minHeight: '100vh', background: 'var(--bg-app)' }}>
      <header style={{ borderBottom: '1px solid var(--border-subtle)', background: 'var(--bg-card)' }}>
       <div style={{ width: '100%', maxWidth: 1200, margin: '0 auto', padding: `14px ${pad}px`,
         display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
          {isMobile && (
            <button type="button" aria-label="Open navigation" onClick={() => setDrawerOpen(true)}
              style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', width: 44, height: 44,
                margin: '-10px 0', background: 'none', border: 'none', cursor: 'pointer', color: 'var(--text-primary)' }}>
              <Menu size={22} />
            </button>
          )}
          {/* Brand in the navbar, mirroring the merchant top bar: logo mark always,
              the wordmark alongside it on desktop. */}
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0, flexShrink: 0 }}>
            <img src={logoImage} alt="ManyOrder" style={{ width: 32, height: 32, borderRadius: 6, flexShrink: 0 }} />
            {!isMobile && <span style={{ fontSize: 16, fontWeight: 600, color: 'var(--text-primary)' }}>ManyOrder</span>}
          </div>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, minWidth: 0 }}>
          {/* The admin email is not shown here; the sidebar already says Platform Admin. */}
          <Button variant="secondary" onClick={logout}>Log out</Button>
        </div>
       </div>
      </header>

      <div style={{ display: 'flex', alignItems: 'flex-start', width: '100%', maxWidth: 1200, margin: '0 auto',
        padding: `0 ${pad}px`, gap: isMobile ? 0 : 24 }}>
        {!isMobile && (
          <nav aria-label="Admin sections" style={{ width: 180, flexShrink: 0, padding: `${pad}px 0`, display: 'flex', flexDirection: 'column', gap: 4 }}>
            <SidebarBrand />
            {NAV.map((n) => navButton(n, !selected && section === n.key, () => goSection(n.key)))}
          </nav>
        )}

        {/* overflow-anchor: none stops the browser's scroll anchoring from nudging the
            viewport when the dashboard's data (and a reopened drill-down) load in above
            the fold after Back, which would otherwise fight the scroll restoration. */}
        <main data-app-content style={{ flex: 1, minWidth: 0, overflowAnchor: 'none', padding: `${pad}px 0` }}>
          {loading && <p style={{ ...adminText.body, color: 'var(--text-secondary)' }}>Loading…</p>}
          {error && <p style={{ ...adminText.body, color: 'var(--error-color)' }}>{error}</p>}

          {!loading && !error && selected && (
            <div>
              <button type="button" onClick={closeStore}
                style={{ ...adminText.body, background: 'none', border: 'none', color: 'var(--primary-solid)', cursor: 'pointer', fontWeight: 600, padding: 0, marginBottom: 10 }}>
                ← All merchants
              </button>
              <h2 style={{ margin: '0 0 2px', ...adminText.title, lineHeight: 1.3 }}>
                {selected.name}{' '}
                <span style={{ color: 'var(--text-muted)', fontWeight: 400 }}>#{selected.id}</span>
              </h2>
              <p className="text-xs" style={{ margin: '0 0 12px', color: 'var(--text-muted)' }}>/{selected.slug}</p>

              <StoreHeader summary={selected} />

              <div ref={tabStripRef} style={{ display: 'flex', gap: 10, borderBottom: '1px solid var(--border-subtle)', marginBottom: 20,
                overflowX: 'auto', flexWrap: 'nowrap', WebkitOverflowScrolling: 'touch' }}>
                {(['overview', 'dashboard', 'customers', 'products', 'orders', 'marketing'] as const).map((t) => (
                  <button key={t} type="button" onClick={() => goTab(t)}
                    ref={tab === t ? activeTabRef : undefined}
                    style={{ padding: '10px 14px', minHeight: ADMIN_SIZE.tapTarget, flexShrink: 0, whiteSpace: 'nowrap', background: 'none', border: 'none',
                      cursor: 'pointer', fontSize: ADMIN_FONT.body, fontWeight: 600, textTransform: 'capitalize',
                      color: tab === t ? 'var(--text-primary)' : 'var(--text-secondary)',
                      borderBottom: tab === t ? '2px solid var(--primary-solid)' : '2px solid transparent' }}>
                    {t}
                  </button>
                ))}
              </div>

              {tab === 'overview' && (
                <StoreDetail
                  merchantId={selected.id}
                  onChanged={() => {
                    adminApi.getMerchant(selected.id).then(setSelected).catch(() => { /* keep the current summary */ });
                    loadMetrics();
                    setMerchantsReload((n) => n + 1);
                  }}
                />
              )}
              {tab === 'dashboard' && (
                <Dashboard
                  store={{ id: String(selected.id), name: selected.name, slug: selected.slug, color: '#000000', currency: selected.currency }}
                  onNavigate={() => goTab('orders')}
                  adminMerchantId={selected.id}
                />
              )}
              {tab === 'customers' && <Customers storeId={selected.id} currency={selected.currency} adminMerchantId={selected.id} readOnly />}
              {tab === 'products' && <ProductsList storeId={selected.id} currency={selected.currency} adminMerchantId={selected.id} readOnly />}
              {tab === 'marketing' && <Marketing storeId={selected.id} currency={selected.currency} adminMerchantId={selected.id} readOnly />}
              {tab === 'orders' && (
                <Orders
                  store={{ id: String(selected.id), name: selected.name, slug: selected.slug, color: '#000000', currency: selected.currency }}
                  onNavigate={() => {}}
                  adminMerchantId={selected.id}
                  readOnly
                />
              )}
            </div>
          )}

          {!loading && !error && !selected && section === 'overview' && (
            <AdminOverview onOpenStore={openStore} onOpenActivity={() => goSection('activity')} onOpenMerchants={() => goSection('merchants')} onViewFollowups={goFollowups} metrics={metrics} />
          )}

          {!loading && !error && !selected && section === 'followups' && (
            <AdminFollowups onOpenStore={openStore} initialStage={followupStage} />
          )}

          {!loading && !error && !selected && section === 'merchants' && (
            <MerchantsList
              onView={(m) => { setSelected(m); openStore(m.id); }}
              onToggleSuspend={toggleSuspend}
              busyId={busyId}
              reloadToken={merchantsReload}
            />
          )}

          {!loading && !error && !selected && section === 'activity' && <AdminActivity onOpenStore={openStore} />}
        </main>
      </div>

      {isMobile && drawerOpen && (
        <div role="dialog" aria-label="Admin navigation" aria-modal="true" onClick={() => setDrawerOpen(false)}
          style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.45)', zIndex: 1100, display: 'flex' }}>
          <div onClick={(e) => e.stopPropagation()}
            style={{ width: 240, maxWidth: '80%', height: '100%', background: 'var(--bg-card)', padding: '16px 12px',
              display: 'flex', flexDirection: 'column', gap: 4, boxShadow: 'var(--shadow-overlay)' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-end', padding: '0 4px 8px' }}>
              <button type="button" aria-label="Close navigation" onClick={() => setDrawerOpen(false)}
                style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', width: 44, height: 44,
                  background: 'none', border: 'none', cursor: 'pointer', color: 'var(--text-secondary)' }}>
                <X size={20} />
              </button>
            </div>
            <SidebarBrand />
            {NAV.map((n) => navButton(n, !selected && section === n.key, () => { goSection(n.key); setDrawerOpen(false); }))}
          </div>
        </div>
      )}

      {notice && <Toast message={notice} />}
    </div>
  );
}
