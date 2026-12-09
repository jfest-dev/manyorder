// @vitest-environment jsdom
import { MemoryRouter } from 'react-router-dom';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { mockMatchMedia } from '../../test-utils/matchMedia';

const overview = vi.fn();
const dashboard = vi.fn();

vi.mock('../../lib/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../lib/api')>();
  return { ...actual, adminApi: { ...actual.adminApi, overview: () => overview(), dashboard: () => dashboard() } };
});

import { AdminOverview } from './AdminOverview';

const OVERVIEW = {
  valueLast30Days: [], valueAllTime: [], ordersPerDay: [], topStores: [],
  needsAttention: { unverifiedOwners: { count: 0, items: [] }, noProducts: { count: 0, items: [] }, noOrders30Days: { count: 0, items: [] }, suspended: { count: 0, items: [] } },
  newestStores: [],
  recentActions: [{ id: 1, actorEmail: 'admin@manyorder.app', actorName: 'Dana Admin', action: 'SUSPEND_MERCHANT', targetType: 'MERCHANT', targetId: 5, merchantId: 5, detail: null, createdAt: '2026-10-02T09:00:00', storeName: 'Kiri Brew' }],
};

const DASHBOARD = {
  window: { range: 'today', fromDate: '2026-11-02', toDate: '2026-11-02', fromUtc: '2026-11-01T16:00:00Z', toUtc: '2026-11-02T16:00:00Z', previousFromUtc: null, previousToUtc: null },
  happened: { orders: { current: 3, previous: null }, sales: [{ currency: 'SGD', value: 50, previousValue: null }], signUps: { current: 1, previous: null }, signIns: { current: 2, previous: null }, stores: [], latestOrders: [] },
  followups: { stageCounts: { all: 0 }, tabCounts: { open: 0, snoozed: 0, done: 0 }, selling: 0, totalOwners: 0, medianDaysToFirstOrder: null, top: [] },
  rightNow: { activeStores: 4, suspendedStores: 1, protectedStores: 0, ownersActive7Days: 2, ownersActive30Days: 3 },
  timingsMs: { total: 1 },
};

beforeEach(() => {
  cleanup();
  mockMatchMedia(false);
  overview.mockReset().mockResolvedValue(OVERVIEW);
  dashboard.mockReset().mockResolvedValue(DASHBOARD);
});

describe('AdminOverview', () => {
  it('shows the simplified sections, including Owners who need help, with recent actions direct', async () => {
    const user = userEvent.setup();
    render(<MemoryRouter><AdminOverview onOpenStore={vi.fn()} /></MemoryRouter>);

    expect(await screen.findByText('What happened')).toBeTruthy();
    // The two old panels are replaced by one Owners who need help card.
    expect(screen.getByText('Owners who need help')).toBeTruthy();
    expect(screen.queryByText('Needs your action')).toBeNull();
    expect(screen.queryByText('Where sign-ups stop')).toBeNull();
    expect(screen.getByText('Recent actions')).toBeTruthy();
    expect(screen.queryByText('More details')).toBeNull();
    expect(screen.queryByText('Where people drop off')).toBeNull();
    expect(screen.queryByText('Right now (ignores the dates)')).toBeNull();
    // With no one stuck, the card shows its plain empty sentence.
    expect(screen.getByText('No one needs help here.')).toBeTruthy();

    // Recent actions render directly (no expander), with the readable action and admin name.
    expect(await screen.findByText('Suspended store')).toBeTruthy();
    expect(screen.queryByText('SUSPEND_MERCHANT')).toBeNull();
    expect(screen.getByText(/Dana Admin/)).toBeTruthy();
    void user;
  });

  it('shows every shop in the table, including shops with zero orders (never a bare sentence)', async () => {
    dashboard.mockResolvedValue({
      ...DASHBOARD,
      happened: {
        ...DASHBOARD.happened,
        stores: [
          { id: 1, name: 'Busy Brew', slug: 'busy', currency: 'SGD', orders: 4, sales: 80, lastOrderAt: '2026-11-02T10:00:00' },
          { id: 2, name: 'Quiet Cafe', slug: 'quiet', currency: 'SGD', orders: 0, sales: 0, lastOrderAt: null },
        ],
      },
    });
    render(<MemoryRouter><AdminOverview onOpenStore={vi.fn()} /></MemoryRouter>);
    expect(await screen.findByRole('button', { name: 'Busy Brew' })).toBeTruthy();
    // The zero-order shop is still a row in the table, not hidden behind a sentence.
    expect(screen.getByRole('button', { name: 'Quiet Cafe' })).toBeTruthy();
    expect(screen.queryByText('No store took an order in these dates.')).toBeNull();
  });
});
