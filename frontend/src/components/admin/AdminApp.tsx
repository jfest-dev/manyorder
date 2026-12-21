import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useSearchParams, useLocation, useNavigationType } from 'react-router-dom';
import { LayoutDashboard, HeartHandshake, Store, Activity, type LucideIcon } from 'lucide-react';
import { adminApi, AdminMetrics, AdminMerchantSummary, ApiError } from '../../lib/api';
import { useAuth } from '../../context/AuthContext';
import { useMediaQuery } from '../../hooks/useMediaQuery';
import { useScrollShrink } from '../../hooks/useScrollShrink';
import { useBarsForcedFull } from '../../hooks/useBarsForcedFull';
import { PAGE_PAD_DESKTOP, PAGE_PAD_PHONE } from '../../lib/layout';
import { useConfirmReason } from '../ConfirmDialog';
import { Button } from '../Button';
import { Toast } from '../Toast';
import { ChipBar, ChipButton } from '../ChipBar';
import { PhoneBottomBar } from '../PhoneBottomBar';
import { TabBar, type TabDef } from '../TabBar';
import { BottomNavVisibilityProvider } from '../bottomNavVisibility';
import { PageSkeleton, useSkeletonDelay } from '../Skeleton';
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
import { NavItem } from '../NavItem';
import { ADMIN_FONT, ADMIN_SIZE, adminText } from './adminTokens';
import logoImage from '../../assets/manyorder-logo.png';

type Section = 'overview' | 'followups' | 'merchants' | 'activity';
const SECTIONS: Section[] = ['overview', 'followups', 'merchants', 'activity'];
const NAV: { key: Section; label: string; icon: LucideIcon }[] = [
  { key: 'overview', label: 'Dashboard', icon: LayoutDashboard },
  { key: 'followups', label: 'Follow-ups', icon: HeartHandshake },
  { key: 'merchants', label: 'Merchants', icon: Store },
  { key: 'activity', label: 'Activity', icon: Activity },
];

/** The phone bottom bar tabs: the same four sections (plus More, added by TabBar),
 *  with the same icons as the sidebar. Overview reads as "Overview" here. */
const ADMIN_TABS: TabDef[] = [
  { key: 'overview', screen: 'overview', icon: LayoutDashboard, label: 'Overview' },
  { key: 'followups', screen: 'followups', icon: HeartHandshake, label: 'Follow-ups' },
  { key: 'merchants', screen: 'merchants', icon: Store, label: 'Merchants' },
  { key: 'activity', screen: 'activity', icon: Activity, label: 'Activity' },
];

/** The sidebar brand: the ManyOrder logo and name at the top (the top bar is gone),
 *  then the "Platform Admin" label, mirroring the merchant sidebar. */
function SidebarBrand() {
  return (
    <>
      <div style={{
        display: 'flex', alignItems: 'center', gap: 10,
        padding: '4px 12px 14px', marginBottom: 6, borderBottom: '1px solid var(--border-subtle)',
      }}>
        <img src={logoImage} alt="ManyOrder" style={{ width: 32, height: 32, borderRadius: 'var(--radius-field)', flexShrink: 0 }} />
        <span style={{ fontSize: 16, fontWeight: 600, color: 'var(--text-primary)' }}>ManyOrder</span>
      </div>
      <div style={{ padding: '4px 12px 12px', marginBottom: 8 }}>
        <div style={{ ...adminText.heading, color: 'var(--text-primary)' }}>Platform Admin</div>
      </div>
    </>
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
  const showSkeleton = useSkeletonDelay(loading && !error);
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
  // One shared side gap for the page body (24 desktop, 16 phone), so the content lines
  // up with the sidebar on desktop and the chip on phone.
  const pad = isMobile ? PAGE_PAD_PHONE : PAGE_PAD_DESKTOP;

  // Phone only: shrink the bottom pill when the page is scrolled down, but stay full
  // while a field is focused or a dialog, sheet or the More menu is open. The logo
  // chip at the top never moves or hides; only the pill shrinks.
  const forcedFull = useBarsForcedFull();
  const compact = useScrollShrink(screenKey, isMobile && !forcedFull);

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
    <BottomNavVisibilityProvider>
    <div className="admin-console" style={{ minHeight: '100vh', background: 'var(--bg-app)', display: isMobile ? 'block' : 'flex', alignItems: isMobile ? undefined : 'flex-start' }}>
      {/* Desktop: the sidebar is a 256 white column flush to the left screen edge, with a
          1px right border, like the merchant sidebar. It is sticky and 100dvh so the window
          keeps scrolling (the admin scroll restoration relies on the document scroller)
          while the menu stays in view. The logo and name sit at the top and Log out at the
          bottom. On phones the chip + bottom bar replace it. */}
      {!isMobile && (
        <nav aria-label="Admin sections" style={{ position: 'sticky', top: 0, alignSelf: 'flex-start', height: '100dvh', width: 256, flexShrink: 0, background: 'var(--bg-card)', borderRight: '1px solid var(--border-subtle)', padding: `${pad}px 8px`, display: 'flex', flexDirection: 'column', gap: 4, overflowY: 'auto' }}>
          <SidebarBrand />
          {NAV.map((n) => (
            <NavItem key={n.key} icon={n.icon} label={n.label} active={!selected && section === n.key} onClick={() => goSection(n.key)} />
          ))}
          <div style={{ flex: 1 }} />
          <div style={{ padding: '8px 4px' }}>
            <Button variant="secondary" onClick={logout}>Log out</Button>
          </div>
        </nav>
      )}

      <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column' }}>

        {/* overflow-anchor: none stops the browser's scroll anchoring from nudging the
            viewport when the dashboard's data (and a reopened drill-down) load in above
            the fold after Back, which would otherwise fight the scroll restoration.
            On phones the content keeps bottom room so the last item clears the floating
            pill (56 + its 12 + 12 margins + safe area). */}
        <main data-app-content style={{
          flex: 1, minWidth: 0, overflowAnchor: 'none', padding: `${pad}px`,
          ...(isMobile ? { paddingBottom: 'calc(56px + 12px + 12px + env(safe-area-inset-bottom))' } : {}),
        }}>
          {/* Phone: the logo chip floats at the top left, sticky, never clipped. The
              desktop sidebar holds the logo instead. */}
          {isMobile && (
            <ChipBar
              left={
                <ChipButton onClick={() => goSection('overview')} ariaLabel="ManyOrder admin home" iconOnly>
                  <img src={logoImage} alt="ManyOrder" style={{ width: 28, height: 28, borderRadius: 'var(--radius-field)' }} />
                </ChipButton>
              }
            />
          )}
          {loading && (showSkeleton ? <PageSkeleton /> : null)}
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

      {/* Phone: the floating bottom bar, the same glass pill as the merchant one, with
          the four admin sections and More (holding Log out). No tab reads as active
          while a store is open. */}
      {isMobile && (
        <PhoneBottomBar>
          <TabBar
            tabs={ADMIN_TABS}
            moreItems={[]}
            activeKey={selected ? null : section}
            isScreenActive={() => false}
            onNavigate={(screen) => goSection(screen as Section)}
            resetKey={screenKey}
            compact={compact}
          />
        </PhoneBottomBar>
      )}

      {notice && <Toast message={notice} />}
    </div>
    </BottomNavVisibilityProvider>
  );
}
