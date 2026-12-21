// @vitest-environment jsdom
import { MemoryRouter } from 'react-router-dom';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, cleanup, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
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

  it('has no top bar on desktop: the content starts at the top, with the brand and Log out in the sidebar', async () => {
    const { container } = renderAdmin();
    await screen.findByText('What happened');

    // No full-width header strip and no top bar on desktop any more.
    expect(container.querySelector('header')).toBeNull();

    const main = container.querySelector('main[data-app-content]') as HTMLElement;
    // Merchant page padding on all sides (24 on desktop), not just the vertical.
    expect(main.style.padding).toBe('24px');
    expect(main.style.overflowAnchor).toBe('none');
    // Nothing sits above the content in the right column (the top bar is gone).
    expect(main.previousElementSibling).toBeNull();

    // The logo, name and Log out now live in the sidebar.
    const nav = screen.getByRole('navigation', { name: 'Admin sections' }) as HTMLElement;
    expect(within(nav).getByAltText('ManyOrder')).toBeTruthy();
    expect(within(nav).getByText('ManyOrder')).toBeTruthy();
    expect(within(nav).getByRole('button', { name: 'Log out' })).toBeTruthy();

    // Nothing is capped at the old centred 1200 width any more.
    const capped = [...container.querySelectorAll<HTMLElement>('*')].some((el) => el.style?.maxWidth === '1200px');
    expect(capped).toBe(false);
  });
});

describe('AdminApp phone frame: floating bar, no hamburger or drawer', () => {
  beforeEach(() => mockMatchMedia(true)); // phone

  it('shows the five-tab floating bottom bar (Overview, Follow-ups, Merchants, Activity, More) with no top chip row, hamburger or drawer', async () => {
    renderAdmin();
    await screen.findByText('What happened');

    const bar = screen.getByRole('navigation', { name: 'Primary' });
    for (const name of ['Overview', 'Follow-ups', 'Merchants', 'Activity']) {
      expect(within(bar).getByRole('button', { name })).toBeTruthy();
    }
    expect(within(bar).getByRole('button', { name: 'More menu' })).toBeTruthy();

    // Nothing floats at the top on admin phone: no logo chip, no chip row.
    expect(screen.queryByRole('button', { name: 'ManyOrder admin home' })).toBeNull();
    expect(document.querySelector('.mo-chipbar')).toBeNull();

    // The old hamburger and drawer are gone.
    expect(screen.queryByRole('button', { name: 'Open navigation' })).toBeNull();
    expect(screen.queryByRole('dialog', { name: 'Admin navigation' })).toBeNull();
  });

  it('More opens a sheet with Log out', async () => {
    const user = userEvent.setup();
    renderAdmin();
    await screen.findByText('What happened');

    await user.click(screen.getByRole('button', { name: 'More menu' }));
    const sheet = await screen.findByRole('dialog', { name: 'More menu' });
    expect(within(sheet).getByRole('button', { name: 'Log out' })).toBeTruthy();
    // The ManyOrder logo lives inside the More sheet (as the merchant one does).
    expect(within(sheet).getByAltText('ManyOrder')).toBeTruthy();
  });

  it('a bottom-bar tab navigates to its section and reads as active', async () => {
    const user = userEvent.setup();
    renderAdmin();
    await screen.findByText('What happened');

    const merchantsTab = screen.getByRole('button', { name: 'Merchants' });
    expect(merchantsTab.getAttribute('aria-current')).toBeNull();
    await user.click(merchantsTab);
    expect(screen.getByRole('button', { name: 'Merchants' }).getAttribute('aria-current')).toBe('page');
  });
});
