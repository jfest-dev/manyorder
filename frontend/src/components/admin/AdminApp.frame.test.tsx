// @vitest-environment jsdom
import { MemoryRouter } from 'react-router-dom';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';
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

describe('AdminApp frame alignment', () => {
  it('puts the top bar content and the page body in the same centred 1200 frame with the same side gap', async () => {
    const { container } = renderAdmin();
    await screen.findByText('What happened');

    const header = container.querySelector('header') as HTMLElement;
    const headerFrame = header.firstElementChild as HTMLElement;
    const bodyFrame = header.nextElementSibling as HTMLElement;

    // Both frames are centred at the same max width.
    expect(headerFrame.style.maxWidth).toBe('1200px');
    expect(bodyFrame.style.maxWidth).toBe('1200px');
    expect(headerFrame.style.margin).toContain('auto');
    expect(bodyFrame.style.margin).toContain('auto');

    // Same side gap (24 on desktop) on both frames.
    expect(headerFrame.style.padding).toBe('14px 24px');
    expect(bodyFrame.style.padding).toBe('0px 24px');
  });

  it('drops the admin 20px paddings: the sidebar insets its items and content uses the shared 24px gap', async () => {
    const { container } = renderAdmin();
    await screen.findByText('What happened');

    const nav = screen.getByRole('navigation', { name: 'Admin sections' }) as HTMLElement;
    const main = container.querySelector('main[data-app-content]') as HTMLElement;

    // The sidebar keeps the shared 24px vertical gap and insets its items 8px, like the
    // merchant sidebar; the content keeps the 24px vertical gap with no horizontal padding.
    expect(nav.style.padding).toBe('24px 8px');
    expect(main.style.padding).toBe('24px 0px');
    // The old stray value is gone.
    expect(nav.style.padding).not.toContain('20px');
    expect(main.style.padding).not.toContain('20px');
  });
});
