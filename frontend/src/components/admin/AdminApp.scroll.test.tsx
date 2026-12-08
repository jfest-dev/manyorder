// @vitest-environment jsdom
import { MemoryRouter, useLocation, useNavigationType, useNavigate } from 'react-router-dom';
import { useEffect } from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, cleanup, waitFor, act } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { mockMatchMedia } from '../../test-utils/matchMedia';

// Principle 5, "The page stays where the person is": changing an in-page control (the
// date range) must not scroll the page or add a history entry, while a real screen change
// (section, store or tab) starts at the top, and Back restores the exact scroll position.

const metricsMock = vi.fn();
const searchMock = vi.fn();

vi.mock('../../lib/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../lib/api')>();
  return {
    ...actual,
    adminApi: {
      metrics: () => metricsMock(),
      overview: () => Promise.resolve(OVERVIEW),
      analytics: () => Promise.resolve({}),
      dashboard: () => Promise.resolve(DASHBOARD_MIN),
      listMerchants: () => Promise.resolve([]),
      businessTypes: () => Promise.resolve([]),
      searchMerchants: () => searchMock(),
      getMerchant: vi.fn(),
      auditLog: () => Promise.resolve([]),
    },
  };
});

vi.mock('../../context/AuthContext', () => ({
  useAuth: () => ({ user: { userId: 1, email: 'admin@manyorder.app', role: 'PLATFORM_ADMIN' }, logout: vi.fn() }),
}));

import { AdminApp } from './AdminApp';
import { ConfirmProvider } from '../ConfirmDialog';

const MERCHANT = {
  id: 7, name: 'Kiri Brew', slug: 'kiri', ownerName: 'Demo', ownerEmail: 'demo@x.com',
  status: 'ACTIVE' as const, currency: 'SGD', createdAt: '2026-01-01T00:00:00Z',
  productCount: 3, orderCount: 5, customerCount: 2, ordersLast30Days: 5,
  lastOrderAt: null, archivedAt: null, protectedFromDeletion: false, sales: 250,
};
const METRICS = {
  totalMerchants: 1, activeMerchants: 1, suspendedMerchants: 0, archivedMerchants: 0,
  totalOrders: 5, totalCustomers: 2, newMerchantsLast30Days: 1, owners: 1,
};
const OVERVIEW = {
  valueLast30Days: [], valueAllTime: [],
  ordersPerDay: Array.from({ length: 30 }, (_, i) => ({ date: `2026-09-${String(i + 1).padStart(2, '0')}`, count: 0 })),
  topStores: [],
  needsAttention: {
    unverifiedOwners: { count: 0, items: [] }, noProducts: { count: 0, items: [] },
    noOrders30Days: { count: 0, items: [] }, suspended: { count: 0, items: [] },
  },
  newestStores: [], recentActions: [],
};
const DASHBOARD_MIN = {
  window: { range: 'today', fromDate: '2026-11-02', toDate: '2026-11-02', fromUtc: '2026-11-01T16:00:00Z', toUtc: '2026-11-02T16:00:00Z', previousFromUtc: null, previousToUtc: null },
  happened: { orders: { current: 0, previous: null }, sales: [], signUps: { current: 0, previous: null }, signIns: { current: 0, previous: null }, stores: [], latestOrders: [] },
  needsAction: [],
  dropOff: [{ step: 'signed_up', count: 0, stuck: [] }],
  rightNow: { activeStores: 0, suspendedStores: 0, protectedStores: 0, ownersActive7Days: 0, ownersActive30Days: 0 },
  timingsMs: { total: 1 },
};

// Records the type of every navigation (POP on mount, then PUSH / REPLACE) so a test can
// prove a change did or did not add a history entry.
const navLog: string[] = [];
function NavProbe() {
  const navType = useNavigationType();
  const location = useLocation();
  const navigate = useNavigate();
  useEffect(() => { navLog.push(navType); }, [location.key, navType]);
  return <button type="button" onClick={() => navigate(-1)}>test-back</button>;
}

function renderAdmin() {
  return render(
    <MemoryRouter>
      <ConfirmProvider><AdminApp /></ConfirmProvider>
      <NavProbe />
    </MemoryRouter>,
  );
}

// A settable window.scrollY backed by a variable that window.scrollTo writes, so the
// scroll-restoration settle loop terminates and the stamp reads a real position.
let scrollY = 0;
let scrollToSpy: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  cleanup();
  navLog.length = 0;
  scrollY = 0;
  mockMatchMedia(false); // desktop
  metricsMock.mockReset().mockResolvedValue(METRICS);
  searchMock.mockReset().mockResolvedValue({ content: [MERCHANT], totalElements: 1, totalPages: 1, page: 1 });
  Object.defineProperty(window, 'scrollY', { configurable: true, get: () => scrollY });
  scrollToSpy = vi.spyOn(window, 'scrollTo').mockImplementation(((...args: unknown[]) => {
    const y = typeof args[0] === 'number' ? (args[1] as number) : ((args[0] as { top?: number })?.top ?? 0);
    scrollY = y ?? 0;
  }) as typeof window.scrollTo);
});

afterEach(() => { vi.restoreAllMocks(); });

const scrolledToTop = () => scrollToSpy.mock.calls.some((c) => c[0] === 0 && c[1] === 0);

// Let the mount's POP restore (a single scrollTo(0, 0) that then settles) finish and clear
// the spy, so each test measures only the scrolls its own action caused.
async function settleMount() {
  await act(async () => { await new Promise((r) => requestAnimationFrame(() => r(null))); });
  scrollToSpy.mockClear();
}

describe('AdminApp scroll: the page stays where the person is', () => {
  it('changing the dashboard date range does not scroll to the top and adds no history entry', async () => {
    const user = userEvent.setup();
    renderAdmin();
    await screen.findByText('What happened'); // the dashboard loaded
    await settleMount();
    navLog.length = 0;

    scrollY = 500; // the person has scrolled down the dashboard
    await user.click(screen.getByRole('button', { name: 'Date range' }));
    await user.click(await screen.findByRole('menuitemradio', { name: 'Last 7 days' }));

    expect(scrolledToTop()).toBe(false); // no jump to the top
    expect(scrollY).toBe(500);           // the scroll position is unchanged
    // The range edit replaced the current entry in place: no new entry was pushed.
    expect(navLog).toContain('REPLACE');
    expect(navLog).not.toContain('PUSH');
  });

  it('switching section is a real screen change: it scrolls to the top and pushes an entry', async () => {
    const user = userEvent.setup();
    renderAdmin();
    await screen.findByText('What happened');
    await settleMount();
    navLog.length = 0;

    scrollY = 500;
    await user.click(screen.getByRole('button', { name: 'Merchants' }));
    await screen.findByText('Kiri Brew');

    expect(scrolledToTop()).toBe(true); // a new screen starts at the top
    expect(scrollY).toBe(0);
    expect(navLog).toContain('PUSH');   // a real screen change adds a history entry
  });

  it('Back restores the exact scroll position of the screen it returns to', async () => {
    const user = userEvent.setup();
    renderAdmin();
    await screen.findByText('What happened');
    await settleMount();

    scrollY = 420; // scrolled down the Overview before leaving it
    await user.click(screen.getByRole('button', { name: 'Merchants' }));
    await screen.findByText('Kiri Brew');
    expect(scrollY).toBe(0); // the new screen opened at the top

    await user.click(screen.getByRole('button', { name: 'test-back' }));
    // Back (POP) restores the stamped position of the Overview, not the top.
    await waitFor(() => expect(scrollToSpy).toHaveBeenCalledWith(0, 420));
  });
});
