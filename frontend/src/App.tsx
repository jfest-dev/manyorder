import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Navigate, Route, Routes, useSearchParams } from 'react-router-dom';

import { AppShell } from './components/AppShell';
import { AppErrorBoundary } from './components/AppErrorBoundary';
import { PageSkeleton, useSkeletonDelay } from './components/Skeleton';
import { BottomNavVisibilityProvider } from './components/bottomNavVisibility';
import { useAlert } from './components/ConfirmDialog';
import { Toast } from './components/Toast';
// Small, common entry pages stay eager so /signin and the token links paint at once.
import { SignIn } from './components/screens/SignIn';
import { CreateAccount } from './components/screens/CreateAccount';
import { ForgotPassword } from './components/screens/ForgotPassword';
import { ResetPassword } from './components/screens/ResetPassword';
import { VerifyEmail } from './components/screens/VerifyEmail';
import { ConfirmStoreEmail } from './components/screens/ConfirmStoreEmail';

// Code-split the heavy areas so a storefront visitor never downloads admin, the
// merchant dashboard screens, or onboarding, and vice versa. React.lazy wrappers
// for named exports; each is rendered inside a <Suspense> with an app-styled fallback.
const named = <T,>(p: Promise<Record<string, T>>, name: string) => p.then((m) => ({ default: m[name] as T }));
const AdminApp = lazy(() => named(import('./components/admin/AdminApp'), 'AdminApp'));
const Dashboard = lazy(() => named(import('./components/screens/Dashboard'), 'Dashboard'));
const Orders = lazy(() => named(import('./components/screens/Orders'), 'Orders'));
const AddOrder = lazy(() => named(import('./components/screens/AddOrder'), 'AddOrder'));
const EditOrder = lazy(() => named(import('./components/screens/EditOrder'), 'EditOrder'));
const AllStores = lazy(() => named(import('./components/screens/AllStores'), 'AllStores'));
const CreateStore = lazy(() => named(import('./components/screens/CreateStore'), 'CreateStore'));
const ProductsList = lazy(() => named(import('./components/screens/ProductsList'), 'ProductsList'));
const AddProducts = lazy(() => named(import('./components/screens/AddProducts'), 'AddProducts'));
const EditProduct = lazy(() => named(import('./components/screens/EditProduct'), 'EditProduct'));
const Categories = lazy(() => named(import('./components/screens/Categories'), 'Categories'));
const Customers = lazy(() => named(import('./components/screens/Customers'), 'Customers'));
const Marketing = lazy(() => named(import('./components/screens/Marketing'), 'Marketing'));
const Delivery = lazy(() => named(import('./components/screens/Delivery'), 'Delivery'));
const Settings = lazy(() => named(import('./components/screens/Settings'), 'Settings'));
const OnboardingStep1 = lazy(() => named(import('./components/screens/OnboardingStep1'), 'OnboardingStep1'));
const OnboardingStep2 = lazy(() => named(import('./components/screens/OnboardingStep2'), 'OnboardingStep2'));
const StorefrontApp = lazy(() => named(import('./components/storefront/StorefrontApp'), 'StorefrontApp'));
const TrackOrderView = lazy(() => named(import('./components/storefront/TrackOrderView'), 'TrackOrderView'));

import { useAuth } from './context/AuthContext';
import { ApiError, storesApi, uploadsApi, ordersApi, StoreResponse } from './lib/api';
import { finalizeSlug } from './lib/slug';
import { useNoindex } from './lib/useNoindex';
import { useOrderStream } from './hooks/useOrderStream';
import { NewOrderPill } from './components/NewOrderPill';

type Screen =
  | 'dashboard'
  | 'onboarding-1'
  | 'onboarding-2'
  | 'orders-all'
  | 'orders-pending'
  | 'orders-completed'
  | 'orders-add'
  | 'orders-edit'
  | 'stores-all'
  | 'stores-create'
  | 'products-all'
  | 'products-add'
  | 'products-edit'
  | 'products-categories'
  | 'customers'
  | 'marketing'
  | 'delivery'
  | 'settings';

export interface Store {
  id: string;
  name: string;
  slug: string;
  color: string;
  logo?: string;
  currency: string;
  businessType?: string | null;
  contactEmail?: string | null;
  phone?: string | null;
  suspended?: boolean;
}

type DraftStore = {
  name: string;
  category: string;
  color: string;
  currency?: string;
  phone?: string;
  storeLink?: string;
  storeLinkTouched?: boolean;
  streetAddress?: string;
  city?: string;
  postalCode?: string;
  operatingHours?: string;
};

type Draft = {
  store: DraftStore;
  products: any[];
};

const DRAFT_KEY = 'manyorder_draft_v1';

/** Screens a STAFF account must not reach (Module 1 RBAC). The API enforces this too. */
const STAFF_BLOCKED_SCREENS: Screen[] = [
  'stores-create',
  'settings',
  'delivery',
  'marketing',
  'customers',
  'products-add',
  'products-edit',
  'orders-add',
  'orders-edit',
];

/** The `?screen=` value for a screen, or null when it carries none (keeps `/app`
 *  clean for the default, and onboarding is store-state-driven, not URL-restored). */
function paramForScreen(screen: Screen): string | null {
  return screen === 'dashboard' || screen === 'onboarding-1' || screen === 'onboarding-2'
    ? null
    : screen;
}

/**
 * Map a `?screen=` value (from a refresh, deep-link, or Back/Forward) to the
 * screen to actually show. The switch-based screens live under one route, so
 * this restores the current screen from the URL - with a few values deliberately
 * not restored as-is:
 *   - onboarding is driven by store state, not the URL;
 *   - orders-edit / products-edit need a selected record id the URL doesn't
 *     carry, so with no id in state they fall back to their list;
 *   - a staff account can never land on an owner-only screen via a stale/hand-
 *     crafted URL.
 * Anything unknown falls through to the dashboard (renderScreen's default too).
 */
function resolveScreen(
  raw: string | null,
  isStaff: boolean,
  editingOrderId: number | null,
  editingProductId: number | null,
): Screen {
  if (!raw) return 'dashboard';
  if (raw === 'onboarding-1' || raw === 'onboarding-2') return 'dashboard';
  if (isStaff && STAFF_BLOCKED_SCREENS.includes(raw as Screen)) return 'dashboard';
  if (raw === 'orders-edit' && editingOrderId == null) return 'orders-all';
  if (raw === 'products-edit' && editingProductId == null) return 'products-all';
  return raw as Screen;
}

function getDraft(): Draft | null {
  try {
    const raw = localStorage.getItem(DRAFT_KEY);
    return raw ? (JSON.parse(raw) as Draft) : null;
  } catch {
    return null;
  }
}

function setDraft(d: Draft) {
  localStorage.setItem(DRAFT_KEY, JSON.stringify(d));
}

function clearDraft() {
  localStorage.removeItem(DRAFT_KEY);
}

function slugify(input: string) {
  return input
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9\s-]/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-');
}

function toStore(s: StoreResponse): Store {
  return {
    id: String(s.id),
    name: s.name,
    slug: s.slug,
    color: s.themeColor || '#000000',
    logo: s.logoUrl || undefined,
    currency: (s.currency || 'SGD').toLowerCase(),
    businessType: s.businessType,
    contactEmail: s.email,
    phone: s.phone,
    suspended: s.suspended,
  };
}

/** App-styled fallback for lazy chunks: a page skeleton (a title block and a couple
 *  of cards) on the normal page background, full-screen on a route boundary or in the
 *  content area inside the merchant shell. A page never shows a lone loading line. */
function AppLoading({ full = false }: { full?: boolean }) {
  // Nothing for the first 300ms, so a fast chunk load never flashes grey.
  const shown = useSkeletonDelay(true);
  if (!shown) return null;
  return (
    <div style={{ minHeight: full ? '100vh' : undefined, background: full ? 'var(--bg-app)' : undefined, padding: full ? '24px' : undefined }}>
      <PageSkeleton cards={2} />
    </div>
  );
}

function RequireAuth({ children }: { children: React.ReactNode }) {
  const { isAuthenticated } = useAuth();
  if (!isAuthenticated) return <Navigate to="/signin" replace />;
  return <>{children}</>;
}

function RedirectIfAuthed({ children }: { children: React.ReactNode }) {
  const { isAuthenticated } = useAuth();
  if (isAuthenticated) return <Navigate to="/app" replace />;
  return <>{children}</>;
}

/** The authenticated merchant/staff dashboard (legacy screen-switcher, now JWT + REST). */
function MerchantApp() {
  const { user, logout } = useAuth();
  const notify = useAlert();
  const [searchParams, setSearchParams] = useSearchParams();
  const isStaff = user?.role === 'STAFF';
  // Owner-only affordances (Create Store, the switcher's Add a store row) use this.
  const isOwner = user?.role === 'MERCHANT';

  const handleSignOut = () => {
    // logout() clears the session and replaces the page with /signin.
    logout();
  };

  // The active screen is mirrored into `?screen=` so a refresh/Back restores it
  // (the two effects below keep URL and state in sync). Restore it here on first
  // load - editingOrderId is always null at mount, so an orders-edit URL falls
  // back to its list.
  const [activeScreen, setActiveScreen] = useState<Screen>(() =>
    resolveScreen(searchParams.get('screen'), isStaff, null, null),
  );

  const [stores, setStores] = useState<Store[]>([]);
  const [storeLimit, setStoreLimit] = useState(5); // fallback until the server reports the real limit
  // Support address for the suspended-store message; the list endpoint reports it
  // from backend config, with a safe default until the first load returns.
  const [supportEmail, setSupportEmail] = useState('support@manyorder.app');
  const [activeStoreId, setActiveStoreId] = useState<string | null>(null);
  // Unseen new-order count per store id (drives the sidebar badge). Best-effort:
  // fetch failures leave the last known counts rather than surfacing an error.
  const [unseenCounts, setUnseenCounts] = useState<Record<string, number>>({});
  const [editingOrderId, setEditingOrderId] = useState<number | null>(null);
  const [editingProductId, setEditingProductId] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const showStoresSkeleton = useSkeletonDelay(loading);
  const [storeUnavailable, setStoreUnavailable] = useState(false);
  // The onboarding logo pick, held here (not in the localStorage draft - a File
  // can't be serialized) so it survives the step 1 → step 2 transition and is
  // uploaded only when the store is actually created.
  const [pendingLogoFile, setPendingLogoFile] = useState<File | null>(null);
  // The store is created for real when step 1 completes (so step 2 saves real
  // products against a real store, the same flow as the dashboard). Its id is
  // held here so a Back to step 1 updates that store instead of creating a
  // second one, and so step 2 can render against it.
  const [onboardingStoreId, setOnboardingStoreId] = useState<string | null>(null);

  // Unsaved-changes guard. A screen (Edit Product) registers a guard here; while
  // it has unsaved edits it intercepts navigation away (Back button, sidebar, or
  // browser Back), returning false and running its own Save/Discard/Cancel dialog,
  // then invoking the pending navigation once the user chooses to leave.
  const leaveGuardRef = useRef<((intent: () => void) => boolean) | null>(null);
  const registerLeaveGuard = useCallback(
    (fn: ((intent: () => void) => boolean) | null) => { leaveGuardRef.current = fn; },
    [],
  );
  // Latest active screen, for the URL->state guard (its effect deps are the URL).
  const activeScreenRef = useRef(activeScreen);
  useEffect(() => { activeScreenRef.current = activeScreen; }, [activeScreen]);

  // --- Screen <-> URL sync (single-route screen-switcher) ---
  // State is the source of truth for what's rendered; the URL mirrors it so a
  // refresh restores the screen and Back/Forward walk screen-to-screen.
  const firstUrlSync = useRef(true);

  // State -> URL. New screens PUSH a history entry (so Back returns to the prior
  // screen); the initial mount only normalises the URL with REPLACE (e.g. an
  // orders-edit reload rewritten to orders-all) so we don't seed junk history.
  useEffect(() => {
    const desired = paramForScreen(activeScreen);
    const current = searchParams.get('screen');
    const replace = firstUrlSync.current;
    firstUrlSync.current = false;
    if ((desired ?? null) === (current ?? null)) return; // already in sync
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        if (desired) next.set('screen', desired);
        else next.delete('screen');
        return next;
      },
      { replace },
    );
    // Only react to activeScreen changes; reading searchParams here must not
    // re-trigger this effect or a Back would be pushed straight back.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeScreen]);

  // URL -> state, for Back/Forward only (the initial URL is already applied by
  // the initializer above). Skips onboarding, which is store-state-driven.
  const mountedUrlSync = useRef(false);
  useEffect(() => {
    if (!mountedUrlSync.current) {
      mountedUrlSync.current = true;
      return;
    }
    const current = activeScreenRef.current;
    if (current === 'onboarding-1' || current === 'onboarding-2') return;
    const target = resolveScreen(searchParams.get('screen'), isStaff, editingOrderId, editingProductId);
    if (target === current) return;
    const apply = () => setActiveScreen(target);
    // A registered guard (unsaved edits) can intercept Back/Forward: keep the
    // current screen shown and restore the URL to match while it prompts.
    if (leaveGuardRef.current && !leaveGuardRef.current(apply)) {
      const desired = paramForScreen(current);
      setSearchParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          if (desired) next.set('screen', desired);
          else next.delete('screen');
          return next;
        },
        { replace: true },
      );
      return;
    }
    apply();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams]);

  const refreshStores = async (silent = false) => {
    if (!user) return;
    // A silent refresh (e.g. after saving a Settings card) keeps the current
    // screen mounted so inline confirmations survive; it just re-syncs the
    // store list. A normal refresh shows the full-screen loading state.
    if (!silent) setLoading(true);
    setStoreUnavailable(false);
    try {
      let mapped: Store[] = [];
      if (isStaff) {
        if (user.staffStoreId != null) {
          try {
            const store = await storesApi.get(user.staffStoreId);
            mapped = [toStore(store)];
            setStoreLimit(1);
          } catch (e) {
            // Store archived (or access revoked): lock the staff account out
            // gracefully instead of erroring on a store that no longer exists.
            if (e instanceof ApiError && (e.status === 404 || e.status === 403)) {
              setStoreUnavailable(true);
            } else {
              throw e;
            }
          }
        }
      } else {
        const response = await storesApi.list();
        mapped = response.stores.map(toStore);
        setStoreLimit(response.limit);
        if (response.supportEmail) setSupportEmail(response.supportEmail);
      }

      setStores(mapped);

      setActiveStoreId((current) =>
        current && mapped.some((s) => s.id === current) ? current : mapped[0]?.id ?? null,
      );

      // Merchant with no stores yet -> onboarding wizard (account first, store second).
      if (!isStaff && mapped.length === 0) {
        setActiveScreen('onboarding-1');
      } else {
        setActiveScreen((current) =>
          current === 'onboarding-1' || current === 'onboarding-2' ? 'dashboard' : current,
        );
      }
    } catch (e: any) {
      // A 401 already triggered a sign-out redirect in the API layer. For any
      // other failure, surface it as an inline state instead of a native alert()
      // and don't leave a half-rendered shell with no stores.
      if (!(e instanceof ApiError && e.status === 401)) {
        console.error('LOAD STORES ERROR:', e);
        setStoreUnavailable(true);
      }
    } finally {
      if (!silent) setLoading(false);
    }
  };

  useEffect(() => {
    refreshStores();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.userId]);

  const activeStore = useMemo(
    () => stores.find((s) => s.id === activeStoreId) || null,
    [stores, activeStoreId],
  );

  // Sidebar new-order badge: pull the per-store unseen counts on load, every 60s,
  // and whenever the tab regains focus. Best-effort and silent (a failed poll
  // keeps the last known counts rather than clearing the badge or erroring).
  const unseenWarnedRef = useRef(false);
  const refreshUnseenCounts = useCallback(async () => {
    try {
      const counts = await ordersApi.unseenCounts();
      const next: Record<string, number> = {};
      for (const c of counts) next[String(c.storeId)] = c.count;
      setUnseenCounts(next);
      unseenWarnedRef.current = false; // recovered; allow a fresh warning next time
    } catch (e) {
      // Badge is best-effort (a failed poll keeps the last counts), but warn once
      // so a real backend failure isn't completely invisible in the console.
      if (!unseenWarnedRef.current) {
        unseenWarnedRef.current = true;
        console.warn('Could not refresh unseen order counts (badge may be stale):', e);
      }
    }
  }, []);

  // The badge is now pushed live by the order stream (below), so this poll is only a
  // slow safety net: every 5 minutes, and on tab focus. It only re-counts; it never
  // reloads any list.
  useEffect(() => {
    if (loading || stores.length === 0) return;
    refreshUnseenCounts();
    const id = window.setInterval(refreshUnseenCounts, 5 * 60_000);
    const onFocus = () => refreshUnseenCounts();
    window.addEventListener('focus', onFocus);
    return () => { window.clearInterval(id); window.removeEventListener('focus', onFocus); };
  }, [loading, stores.length, refreshUnseenCounts]);

  // Live new-order stream. A bump of this tick tells the open Orders screen (the
  // active store's) to quietly reload; it is only ever raised for the active store or
  // on a resync. The active store id is read through a ref so the stream callbacks stay
  // stable and never tear the connection down on a store switch.
  const [ordersLiveTick, setOrdersLiveTick] = useState(0);
  const activeStoreIdRef = useRef(activeStoreId);
  useEffect(() => { activeStoreIdRef.current = activeStoreId; }, [activeStoreId]);
  const bumpOrdersLive = useCallback(() => setOrdersLiveTick((n) => n + 1), []);

  // A short global heads-up (one at a time) shown when a new order arrives and the
  // merchant is NOT on that store's Orders list. It counts up, fades after 8 seconds,
  // and tapping it opens that store's Orders.
  const [orderNotice, setOrderNotice] = useState<{ storeId: string; count: number } | null>(null);
  const noticeTimer = useRef<number | null>(null);
  const ORDERS_SCREENS: Screen[] = ['orders-all', 'orders-pending', 'orders-completed'];
  const showOrderNotice = useCallback((storeId: string) => {
    setOrderNotice((cur) => (cur && cur.storeId === storeId ? { storeId, count: cur.count + 1 } : { storeId, count: 1 }));
    if (noticeTimer.current) window.clearTimeout(noticeTimer.current);
    noticeTimer.current = window.setTimeout(() => setOrderNotice(null), 8000);
  }, []);
  useEffect(() => () => { if (noticeTimer.current) window.clearTimeout(noticeTimer.current); }, []);

  const handleStreamNewOrder = useCallback((e: { storeId: number }) => {
    refreshUnseenCounts();
    const sid = String(e.storeId);
    const viewingThisStoreOrders =
      ORDERS_SCREENS.includes(activeScreenRef.current) && activeStoreIdRef.current === sid;
    if (viewingThisStoreOrders) {
      bumpOrdersLive(); // the Orders list handles it inline (straight insert or its pill)
    } else {
      showOrderNotice(sid); // any other screen, or another store: a heads-up notice
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [refreshUnseenCounts, bumpOrdersLive, showOrderNotice]);
  const handleStreamResync = useCallback(() => {
    refreshUnseenCounts();
    bumpOrdersLive();
  }, [refreshUnseenCounts, bumpOrdersLive]);

  // Tap the notice: clear it, switch store if needed, and open that store's Orders.
  const openOrdersFromNotice = () => {
    const n = orderNotice;
    if (!n) return;
    if (noticeTimer.current) window.clearTimeout(noticeTimer.current);
    setOrderNotice(null);
    if (n.storeId !== activeStoreId) handleStoreChange(n.storeId);
    navigateScreen('orders-all');
  };
  useOrderStream({
    enabled: !loading && stores.length > 0,
    onNewOrder: handleStreamNewOrder,
    onResync: handleStreamResync,
  });

  // Switching stores is instant (all stores are already loaded), so it can feel
  // like nothing happened. A brief toast confirms the switch.
  const [storeSwitchNotice, setStoreSwitchNotice] = useState<string | null>(null);
  const storeSwitchTimer = useRef<number | null>(null);
  const handleStoreChange = (storeId: string) => {
    if (storeId === activeStoreId) return;
    setActiveStoreId(storeId);
    const target = stores.find((s) => s.id === storeId);
    if (target) {
      setStoreSwitchNotice(target.name);
      if (storeSwitchTimer.current) window.clearTimeout(storeSwitchTimer.current);
      storeSwitchTimer.current = window.setTimeout(() => setStoreSwitchNotice(null), 2200);
    }
  };

  const createStoreOnServer = async (draft: DraftStore, logoFile?: File | null): Promise<Store> => {
    // Deferred logo upload: the file only reaches the image host now, as part of
    // creating the store, so an abandoned onboarding never leaves an orphan.
    let logoUrl: string | undefined;
    if (logoFile) {
      logoUrl = (await uploadsApi.logo(logoFile)).url;
    }
    const created = await storesApi.create({
      // No silent default: Create Store now requires a non-empty business name
      // client-side, and the backend enforces @NotBlank as the final guard.
      storeName: draft.name?.trim() || '',
      slug: finalizeSlug(slugify(draft.storeLink ?? '')) || undefined,
      businessType: draft.category || undefined,
      currency: (draft.currency || 'sgd').toUpperCase(),
      themeColor: draft.color || '#000000',
      logoUrl,
      storePhone: draft.phone || undefined,
      streetAddress: draft.streetAddress || undefined,
      city: draft.city || undefined,
      postalCode: draft.postalCode || undefined,
      operatingHours: draft.operatingHours || undefined,
    });
    return toStore(created);
  };

  // Re-entry from step 2 -> step 1 -> Continue: update the store we already
  // created rather than creating a second one. The logo is only re-uploaded when
  // a genuinely new file was picked (CreateStore re-emits the same File reference
  // when the logo is untouched, so reference-equality detects a real change).
  const updateStoreOnServer = async (storeId: string, draft: DraftStore, logoFile?: File | null): Promise<Store> => {
    let logoUrl: string | undefined;
    if (logoFile && logoFile !== pendingLogoFile) {
      logoUrl = (await uploadsApi.logo(logoFile)).url;
    }
    const updated = await storesApi.update(Number(storeId), {
      storeName: draft.name?.trim() || '',
      slug: finalizeSlug(slugify(draft.storeLink ?? '')) || undefined,
      businessType: draft.category || undefined,
      currency: (draft.currency || 'sgd').toUpperCase(),
      themeColor: draft.color || '#000000',
      storePhone: draft.phone || undefined,
      streetAddress: draft.streetAddress || undefined,
      city: draft.city || undefined,
      postalCode: draft.postalCode || undefined,
      operatingHours: draft.operatingHours || undefined,
      logoUrl, // undefined leaves the existing logo unchanged
    });
    return toStore(updated);
  };

  // Onboarding step 1 -> create the store for real now, then continue to the
  // products step so it saves real products against a real store (the same flow
  // as the dashboard). A Back + Continue updates that store, never duplicating it.
  const handleOnboardingStoreDraft = async (data: DraftStore & { logoFile?: File | null }) => {
    const { logoFile, ...store } = data;
    // Persist the store fields locally so a Back to step 1 repopulates the form.
    setDraft({ store, products: [] });
    try {
      if (onboardingStoreId) {
        const updated = await updateStoreOnServer(onboardingStoreId, store, logoFile);
        setStores((prev) => prev.map((s) => (s.id === updated.id ? updated : s)));
        setActiveStoreId(updated.id);
        if (logoFile) setPendingLogoFile(logoFile);
      } else {
        const created = await createStoreOnServer(store, logoFile);
        setOnboardingStoreId(created.id);
        setStores((prev) => [...prev, created]);
        setActiveStoreId(created.id);
        setPendingLogoFile(logoFile ?? null);
      }
      setActiveScreen('onboarding-2');
    } catch (e: any) {
      // Stay on step 1 and surface the error (e.g. 409 slug already taken).
      await notify({ message: e instanceof ApiError ? e.message : "We couldn't create the store. Check your connection and try again." });
    }
  };

  // Onboarding done (Skip or Finish): the store and any products are already
  // persisted, so this just clears the draft state and lands on the dashboard.
  const finalizeOnboarding = () => {
    clearDraft();
    setPendingLogoFile(null);
    setOnboardingStoreId(null);
    setActiveScreen('dashboard');
  };

  // In-dashboard Create Store (stores 2-3) -> no products step, create directly.
  const handleDirectStoreCreate = async (data: DraftStore & { logoFile?: File | null }) => {
    if (stores.length >= storeLimit) {
      await notify({ message: `Store limit reached (${stores.length} of ${storeLimit}).` });
      setActiveScreen('stores-all');
      return;
    }
    const { logoFile, ...store } = data;
    try {
      const newStore = await createStoreOnServer(store, logoFile);
      setStores((prev) => [...prev, newStore]);
      setActiveStoreId(newStore.id);
      setActiveScreen('dashboard');
    } catch (e: any) {
      await notify({ message: e instanceof ApiError ? e.message : "We couldn't create the store. Check your connection and try again." });
    }
  };

  const handleStoreUpdate = (updated: Partial<Store> & { id: string }) => {
    setStores((prev) => prev.map((s) => (s.id === updated.id ? { ...s, ...updated } : s)));
  };

  // After archiving: leave Settings, then reload. refreshStores re-selects a
  // remaining store, or drops to onboarding if that was the owner's last one.
  const handleStoreArchived = () => {
    setActiveScreen('dashboard');
    void refreshStores();
  };

  const navigateScreen = (screen: string) => {
    if (isStaff && STAFF_BLOCKED_SCREENS.includes(screen as Screen)) {
      void notify({ message: 'Staff accounts can view orders and products only.' });
      return;
    }
    const apply = () => {
      setActiveScreen(screen as Screen);
      // Opening the Orders screen no longer clears the badge: the order part now counts
      // orders still waiting for the merchant (PENDING) and drops only when one leaves
      // PENDING. Mark-seen is still called so the WhatsApp request part clears, then the
      // count is re-synced to its true value (pending orders stay counted).
      if (screen === 'orders-all' && activeStoreId) {
        ordersApi.markSeen(Number(activeStoreId)).then(refreshUnseenCounts).catch(() => {});
      }
    };
    // A registered guard (unsaved edits) intercepts and prompts before leaving.
    if (leaveGuardRef.current && !leaveGuardRef.current(apply)) return;
    apply();
  };

  const renderScreen = () => {
    if (loading) {
      return showStoresSkeleton ? <PageSkeleton cards={2} /> : null;
    }

    // A Log out affordance for the placeholder states that render without the
    // sidebar store switcher (which is where the only other merchant Log out lives),
    // so a signed-in user is never stranded with no way out.
    const signOutButton = (
      <button type="button" onClick={handleSignOut}
        style={{ height: 40, padding: '0 18px', borderRadius: 8, border: '1px solid var(--border-strong)',
          background: 'var(--bg-card)', color: 'var(--text-primary)', fontSize: 14, fontWeight: 600, cursor: 'pointer' }}>
        Log out
      </button>
    );

    if (isStaff && storeUnavailable) {
      return (
        <div style={{ minHeight: '60vh', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', textAlign: 'center', gap: '16px', padding: '24px' }}>
          <div>
            <h2>This store is no longer available</h2>
            <p className="text-small" style={{ color: 'var(--text-secondary)', maxWidth: '420px' }}>
              The store you're assigned to has been closed by its owner. Please contact them if you
              think this is a mistake.
            </p>
          </div>
          {signOutButton}
        </div>
      );
    }

    // The Dashboard needs an active store; when none is selected (a defensive
    // edge, since a merchant with no stores is routed to onboarding) show a
    // neutral placeholder instead of a store-scoped screen.
    const noStoreFallback = (
      <div style={{ minHeight: '50vh', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', textAlign: 'center', gap: '16px', padding: '24px' }}>
        <div>
          <h2>No store selected</h2>
          <p className="text-small" style={{ color: 'var(--text-secondary)', maxWidth: '420px' }}>
            Pick or create a store to see its dashboard.
          </p>
        </div>
        {signOutButton}
      </div>
    );

    // A suspended active store: the owner cannot manage it (and reached this signed
    // in only because the store was suspended mid-session). Explain why, with a way
    // out, on every screen, instead of the store dashboard or "No store selected".
    if (activeStore?.suspended) {
      return (
        <div style={{ minHeight: '50vh', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', textAlign: 'center', gap: '16px', padding: '24px' }}>
          <div>
            <h2>Store suspended</h2>
            <p className="text-small" style={{ color: 'var(--text-secondary)', maxWidth: '420px' }}>
              Your store has been suspended. Please contact support at{' '}
              <a href={`mailto:${supportEmail}`} style={{ color: 'inherit' }}>{supportEmail}</a>.
            </p>
          </div>
          {signOutButton}
        </div>
      );
    }

    const dashboardScreen = activeStore
      ? <Dashboard store={activeStore} onNavigate={navigateScreen} />
      : noStoreFallback;

    switch (activeScreen) {
      case 'dashboard':
        return dashboardScreen;

      case 'onboarding-1':
        return (
          <OnboardingStep1 canExit={false} onExit={() => setActiveScreen('dashboard')}>
            <CreateStore
              onComplete={handleOnboardingStoreDraft}
              onNavigate={navigateScreen as any}
              onSignOut={handleSignOut}
              initialLogoFile={pendingLogoFile}
              initialData={getDraft()?.store}
            />
          </OnboardingStep1>
        );

      case 'onboarding-2':
        return activeStore ? (
          <OnboardingStep2 onSkip={finalizeOnboarding} onBack={() => setActiveScreen('onboarding-1')} onSignOut={handleSignOut}>
            <AddProducts
              storeId={Number(activeStore.id)}
              storeName={activeStore.name}
              storeLink={activeStore.slug}
              storeColor={activeStore.color}
              currency={activeStore.currency}
              showHeader={false}
              onNavigate={navigateScreen as any}
              onFinish={finalizeOnboarding}
            />
          </OnboardingStep2>
        ) : (
          noStoreFallback
        );

      case 'orders-all':
      case 'orders-pending':
      case 'orders-completed':
        return activeStore ? (
          <Orders
            store={activeStore}
            onNavigate={navigateScreen as any}
            initialStatus={
              activeScreen === 'orders-pending' ? 'PENDING'
              : activeScreen === 'orders-completed' ? 'COMPLETED'
              : 'ALL'
            }
            canEdit={!isStaff}
            onEditOrder={(orderId) => {
              setEditingOrderId(orderId);
              setActiveScreen('orders-edit');
            }}
            liveTick={ordersLiveTick}
            onOrdersChanged={refreshUnseenCounts}
          />
        ) : (
          noStoreFallback
        );
      case 'orders-add':
        return activeStore ? (
          <AddOrder store={activeStore} onNavigate={navigateScreen as any} />
        ) : (
          noStoreFallback
        );
      case 'orders-edit':
        return activeStore && editingOrderId != null ? (
          <EditOrder store={activeStore} orderId={editingOrderId} onNavigate={navigateScreen as any} />
        ) : (
          noStoreFallback
        );

      case 'stores-all':
        return (
          <AllStores
            stores={stores}
            activeStoreId={activeStoreId || ''}
            onStoreChange={handleStoreChange}
            onNavigate={navigateScreen as any}
            storeLimit={storeLimit}
            isOwner={isOwner}
          />
        );

      case 'stores-create':
        return <CreateStore onComplete={handleDirectStoreCreate} onNavigate={navigateScreen as any} registerLeaveGuard={registerLeaveGuard} />;

      case 'products-all':
        return activeStore ? (
          <ProductsList
            storeId={Number(activeStore.id)}
            currency={activeStore.currency}
            onNavigate={navigateScreen as any}
            onEditProduct={(productId) => {
              setEditingProductId(productId);
              setActiveScreen('products-edit');
            }}
          />
        ) : (
          noStoreFallback
        );
      case 'products-add':
        return activeStore ? (
          <AddProducts
            storeId={Number(activeStore.id)}
            storeName={activeStore.name}
            storeColor={activeStore.color}
            currency={activeStore.currency}
            onNavigate={navigateScreen as any}
            registerLeaveGuard={registerLeaveGuard}
          />
        ) : (
          noStoreFallback
        );
      case 'products-edit':
        return activeStore && editingProductId != null ? (
          <EditProduct
            storeId={Number(activeStore.id)}
            productId={editingProductId}
            storeName={activeStore.name}
            storeSlug={activeStore.slug}
            storeColor={activeStore.color}
            currency={activeStore.currency}
            onNavigate={navigateScreen as any}
            registerLeaveGuard={registerLeaveGuard}
          />
        ) : (
          noStoreFallback
        );
      case 'products-categories':
        return activeStore ? <Categories storeId={Number(activeStore.id)} /> : noStoreFallback;
      case 'customers':
        return activeStore ? (
          <Customers storeId={Number(activeStore.id)} currency={activeStore.currency} />
        ) : (
          noStoreFallback
        );
      case 'marketing':
        return activeStore ? (
          <Marketing storeId={Number(activeStore.id)} currency={activeStore.currency} />
        ) : (
          noStoreFallback
        );

      case 'delivery':
        return activeStore ? (
          <Delivery
            storeId={Number(activeStore.id)}
            currency={activeStore.currency}
            onSaved={() => refreshStores(true)}
          />
        ) : (
          noStoreFallback
        );

      case 'settings':
        return activeStore ? (
          <Settings
            storeId={Number(activeStore.id)}
            onSaved={() => refreshStores(true)}
            onArchived={handleStoreArchived}
          />
        ) : (
          noStoreFallback
        );

      default:
        return dashboardScreen;
    }
  };

  const content = renderScreen();

  // The notice names the store only when it is not the active one (a multi store owner
  // gets a heads-up for a background store).
  const noticeStoreName = orderNotice && orderNotice.storeId !== activeStoreId
    ? (stores.find((s) => s.id === orderNotice.storeId)?.name ?? null)
    : null;
  const noticeLabel = orderNotice
    ? (orderNotice.count === 1 ? '1 new order' : `${orderNotice.count} new orders`)
      + (noticeStoreName ? ` at ${noticeStoreName}` : '')
    : '';
  const orderNoticeEl = orderNotice ? (
    <div className="mo-order-notice-wrap" aria-live="polite">
      <NewOrderPill label={noticeLabel} onClick={openOrdersFromNotice} />
    </div>
  ) : null;

  const isOnboarding = activeScreen === 'onboarding-1' || activeScreen === 'onboarding-2';
  if (isOnboarding) return <Suspense fallback={<AppLoading full />}>{content}</Suspense>;

  return (
    <BottomNavVisibilityProvider>
      <AppShell
        activeItem={activeScreen}
        onNavigate={navigateScreen}
        stores={stores}
        activeStoreId={activeStoreId || ''}
        onStoreChange={handleStoreChange}
        unseenCounts={unseenCounts}
        storeLimit={storeLimit}
      >
        {orderNoticeEl}
        <Suspense fallback={<AppLoading />}>{content}</Suspense>
      </AppShell>

      {storeSwitchNotice && <Toast message={`Switched to ${storeSwitchNotice}`} />}
    </BottomNavVisibilityProvider>
  );
}

/** Route the authenticated area by role: Platform Admins get the admin console,
 *  everyone else (MERCHANT/STAFF) gets the merchant dashboard. The server also
 *  enforces this: /admin/** is PLATFORM_ADMIN-only and /merchant/** is not. */
function AuthedApp() {
  const { user, logout } = useAuth();
  useNoindex(); // the signed-in app must not be indexed
  if (user?.role === 'PLATFORM_ADMIN') return <AppErrorBoundary><Suspense fallback={<AppLoading full />}><AdminApp /></Suspense></AppErrorBoundary>;
  if (user?.role === 'MERCHANT' || user?.role === 'STAFF') return <AppErrorBoundary><MerchantApp /></AppErrorBoundary>;
  // Authenticated but the role is missing/unrecognised: never strand the user in
  // an empty merchant shell, show a clear message with a way out.
  return (
    <div style={{ minHeight: '100vh', display: 'flex', flexDirection: 'column', alignItems: 'center',
      justifyContent: 'center', gap: 16, padding: 24, textAlign: 'center', background: 'var(--bg-app)' }}>
      <div>
        <h1 style={{ fontSize: 18, marginBottom: 8 }}>We couldn't load your account</h1>
        <p className="text-small" style={{ color: 'var(--text-secondary)' }}>
          Your session is missing a role. Please sign out and sign in again.
        </p>
      </div>
      <button type="button" onClick={logout}
        style={{ height: 40, padding: '0 18px', borderRadius: 8, border: '1px solid var(--border-strong)',
          background: 'var(--bg-card)', color: 'var(--text-primary)', fontSize: 14, fontWeight: 600, cursor: 'pointer' }}>
        Sign out
      </button>
    </div>
  );
}

export default function App() {
  return (
    <Suspense fallback={<AppLoading full />}>
    <Routes>
      <Route
        path="/signin"
        element={
          <RedirectIfAuthed>
            <SignIn />
          </RedirectIfAuthed>
        }
      />
      <Route
        path="/register"
        element={
          <RedirectIfAuthed>
            <CreateAccount />
          </RedirectIfAuthed>
        }
      />
      <Route path="/forgot-password" element={<ForgotPassword />} />
      <Route path="/reset-password" element={<ResetPassword />} />
      <Route path="/verify-email" element={<VerifyEmail />} />
      <Route path="/confirm-store-email" element={<ConfirmStoreEmail />} />
      <Route
        path="/app"
        element={
          <RequireAuth>
            <AuthedApp />
          </RequireAuth>
        }
      />
      {/* Public storefront - customer-facing, no auth, no dashboard chrome.
          Matched after the static routes above; a reserved-slug guard keeps
          store links from shadowing them. */}
      {/* Private order tracking by token. Before the storefront catch-all so a
          store slug can't shadow it; noindex + no-referrer are set on the page. */}
      <Route path="/track/:token" element={<TrackOrderView />} />
      <Route path="/:slug/*" element={<StorefrontApp />} />
      <Route path="*" element={<Navigate to="/app" replace />} />
    </Routes>
    </Suspense>
  );
}
