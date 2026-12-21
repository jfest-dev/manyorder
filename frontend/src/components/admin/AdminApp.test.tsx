// @vitest-environment jsdom
import { MemoryRouter } from 'react-router-dom';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, cleanup, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { mockMatchMedia } from '../../test-utils/matchMedia';

const suspendMock = vi.fn().mockResolvedValue(undefined);
const searchMock = vi.fn();
const metricsMock = vi.fn();

vi.mock('../../lib/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../lib/api')>();
  return {
    ...actual,
    adminApi: {
      metrics: () => metricsMock(),
      overview: () => Promise.resolve(OVERVIEW),
      analytics: () => Promise.resolve(ANALYTICS_MIN),
      dashboard: () => Promise.resolve(DASHBOARD_MIN),
      listMerchants: () => Promise.resolve([]),
      businessTypes: () => Promise.resolve([]),
      searchMerchants: () => searchMock(),
      suspend: (id: number, reason: string) => suspendMock(id, reason),
      unsuspend: vi.fn().mockResolvedValue(undefined),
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

// Minimal dashboard payload for the <AdminDashboard> that the Overview now shows.
const DASHBOARD_MIN = {
  window: { range: 'today', fromDate: '2026-11-02', toDate: '2026-11-02', fromUtc: '2026-11-01T16:00:00Z', toUtc: '2026-11-02T16:00:00Z', previousFromUtc: null, previousToUtc: null },
  happened: { orders: { current: 0, previous: null }, sales: [], signUps: { current: 0, previous: null }, signIns: { current: 0, previous: null }, stores: [], latestOrders: [] },
  needsAction: [],
  dropOff: [{ step: 'signed_up', count: 0, stuck: [] }],
  rightNow: { activeStores: 0, suspendedStores: 0, protectedStores: 0, ownersActive7Days: 0, ownersActive30Days: 0 },
  timingsMs: { total: 1 },
};

// Minimal range-analytics payload for the embedded <AdminAnalytics> in the Overview.
const ANALYTICS_MIN = {
  window: { range: '30d', fromDate: '2026-09-01', toDate: '2026-09-30', fromUtc: '2026-08-31T16:00:00Z', toUtc: '2026-09-30T16:00:00Z', compare: false, prevFromUtc: null, prevToUtc: null },
  orders: { total: 0, previousTotal: null, byCurrency: [], byDay: [], byStatus: {}, delivery: 0, pickup: 0, guest: 0, cancelled: 0, withDiscount: 0, topStores: [] },
  stores: { newInRange: 0, previousNewInRange: null, active: 0, suspended: 0, archived: 0, firstProductInRange: 0, firstOrderInRange: 0 },
  people: { signIns: 0, signUps: 0, signUpsByMethod: {}, emailVerified: 0, failedSignIns: 0, accountsLocked: 0, passwordResetsRequested: 0, activeOwners7d: 0, activeOwners30d: 0 },
  funnel: { steps: [] },
  snapshot: { outOfStockProducts: 0 },
  timingsMs: { total: 0 },
};

function renderAdmin() {
  return render(<MemoryRouter><ConfirmProvider><AdminApp /></ConfirmProvider></MemoryRouter>);
}

beforeEach(() => {
  cleanup();
  mockMatchMedia(false); // desktop by default
  metricsMock.mockReset().mockResolvedValue(METRICS);
  searchMock.mockReset().mockResolvedValue({ content: [MERCHANT], totalElements: 1, totalPages: 1, page: 1 });
  suspendMock.mockClear();
});

describe('AdminApp', () => {
  it('shows the Overview, then the merchant list under the Merchants nav', async () => {
    const user = userEvent.setup();
    renderAdmin();
    // Overview is the landing section.
    expect(screen.getByText('Platform Admin')).toBeTruthy();
    // The "Cross-store administration" tagline was removed; the brand stands alone.
    expect(screen.queryByText('Cross-store administration')).toBeNull();
    expect(await screen.findByText('What happened')).toBeTruthy(); // the dashboard loaded

    await user.click(screen.getByRole('button', { name: 'Merchants' }));
    expect(await screen.findByText('Kiri Brew')).toBeTruthy();
    expect(screen.getByText('demo@x.com')).toBeTruthy();      // owner
    expect(screen.getByText('/kiri')).toBeTruthy();           // slug in the row
  });

  it('suspends a merchant after confirmation', async () => {
    const user = userEvent.setup();
    renderAdmin();
    await user.click(screen.getByRole('button', { name: 'Merchants' }));
    await screen.findByText('Kiri Brew');

    // Row action (accessible name includes the store); opens the reason dialog.
    await user.click(screen.getByRole('button', { name: 'Suspend Kiri Brew' }));
    // A reason is required before the Suspend button enables.
    await user.type(await screen.findByLabelText('Reason'), 'Spam listings');
    await user.click(screen.getByRole('button', { name: 'Suspend' }));

    await waitFor(() => expect(suspendMock).toHaveBeenCalledWith(7, 'Spam listings'));
  });

  it('on mobile, the floating bottom bar navigates between sections (no drawer)', async () => {
    mockMatchMedia(true);
    const user = userEvent.setup();
    renderAdmin();
    await screen.findByText('What happened'); // Overview loaded

    // No hamburger or drawer on mobile; the floating bottom bar carries the sections.
    expect(screen.queryByRole('button', { name: 'Open navigation' })).toBeNull();
    const bar = screen.getByRole('navigation', { name: 'Primary' });
    await user.click(within(bar).getByRole('button', { name: 'Merchants' }));

    expect(await screen.findByText('Kiri Brew')).toBeTruthy(); // navigated
  });

  it('left nav switches between Dashboard, Merchants and Activity', async () => {
    const user = userEvent.setup();
    renderAdmin();
    await screen.findByText('What happened'); // Dashboard (default)

    await user.click(screen.getByRole('button', { name: 'Merchants' }));
    expect(await screen.findByText('Kiri Brew')).toBeTruthy();

    await user.click(screen.getByRole('button', { name: 'Activity' }));
    expect(await screen.findByText('Changes platform admins made across all stores.')).toBeTruthy();

    await user.click(screen.getByRole('button', { name: 'Dashboard' }));
    expect(await screen.findByText('What happened')).toBeTruthy();
  });

  it('shows nothing then a page skeleton while first loading, never the loading line', async () => {
    metricsMock.mockReset().mockReturnValue(new Promise(() => {})); // never resolves
    const { container } = renderAdmin();
    expect(container.querySelector('.mo-skeleton')).toBeNull();
    await waitFor(() => expect(container.querySelector('.mo-skeleton')).toBeTruthy());
    expect(screen.queryByText('Loading…')).toBeNull();
  });
});
