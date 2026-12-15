// @vitest-environment jsdom
import { MemoryRouter } from 'react-router-dom';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, cleanup, within } from '@testing-library/react';
import { mockMatchMedia } from '../../test-utils/matchMedia';

// The admin top bar and the page body share one centred 1200px frame with the same side
// gap (24 desktop), so the logo lines up with the sidebar and Log out with the right edge.
// The admin's own 20px paddings are gone in favour of the shared layout value.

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

const METRICS = {
  totalMerchants: 1, activeMerchants: 1, suspendedMerchants: 0, archivedMerchants: 0,
  totalOrders: 5, totalCustomers: 2, newMerchantsLast30Days: 1,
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

function renderAdmin() {
  return render(<MemoryRouter><ConfirmProvider><AdminApp /></ConfirmProvider></MemoryRouter>);
}

beforeEach(() => {
  cleanup();
  mockMatchMedia(false); // desktop
  metricsMock.mockReset().mockResolvedValue(METRICS);
  searchMock.mockReset().mockResolvedValue({ content: [], totalElements: 0, totalPages: 1, page: 1 });
});

describe('AdminApp desktop layout matches the merchant shell', () => {
  it('makes the sidebar a flush, full-height sticky 256 white column with a right border', async () => {
    renderAdmin();
    await screen.findByText('What happened');

    const nav = screen.getByRole('navigation', { name: 'Admin sections' }) as HTMLElement;

    // Flush to the left edge and full height, kept in view by sticky (so the window, not an
    // inner box, stays the scroller for scroll restoration).
    expect(nav.style.position).toBe('sticky');
    expect(nav.style.top).toBe('0px');
    expect(nav.style.height).toBe('100dvh');
    // A 256 white column with a 1px right border, like the merchant sidebar; items inset 8.
    expect(nav.style.width).toBe('256px');
    expect(nav.style.background).toBe('var(--bg-card)');
    expect(nav.style.borderRight).toContain('1px');
    expect(nav.style.padding).toBe('24px 8px');
  });

  it('puts a 56px sticky top bar in the right column and the merchant page padding on the content, with no centred 1200 frame or full-width header strip', async () => {
    const { container } = renderAdmin();
    await screen.findByText('What happened');

    // No full-width header strip on desktop any more.
    expect(container.querySelector('header')).toBeNull();

    const main = container.querySelector('main[data-app-content]') as HTMLElement;
    // Merchant page padding on all sides (24 on desktop), not just the vertical.
    expect(main.style.padding).toBe('24px');
    expect(main.style.overflowAnchor).toBe('none');

    // The top bar sits just above the content in the right column: 56px, white, sticky.
    const topbar = main.previousElementSibling as HTMLElement;
    expect(topbar.style.height).toBe('56px');
    expect(topbar.style.position).toBe('sticky');
    expect(topbar.style.top).toBe('0px');
    expect(topbar.style.background).toBe('var(--bg-card)');
    // The brand and Log out live in the top bar.
    expect(within(topbar).getByText('ManyOrder')).toBeTruthy();
    expect(within(topbar).getByRole('button', { name: 'Log out' })).toBeTruthy();

    // Nothing is capped at the old centred 1200 width any more.
    const capped = [...container.querySelectorAll<HTMLElement>('*')].some((el) => el.style?.maxWidth === '1200px');
    expect(capped).toBe(false);
  });
});
