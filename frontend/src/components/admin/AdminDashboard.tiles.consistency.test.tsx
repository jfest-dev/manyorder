// @vitest-environment jsdom
import { MemoryRouter } from 'react-router-dom';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, cleanup, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { mockMatchMedia } from '../../test-utils/matchMedia';

// E: every admin dashboard tile opens a list whose total equals the number on the tile,
// against one consistent fixture. The shop statuses partition cleanly, so
// Active + Suspended + Deleted = Shops, and Protected is a live-only cross-cutting tag.

const dashboard = vi.fn();
const listMerchants = vi.fn();
const ordersList = vi.fn();
const customersList = vi.fn();
const ownersList = vi.fn();
vi.mock('../../lib/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../lib/api')>();
  return {
    ...actual,
    adminApi: {
      ...actual.adminApi,
      dashboard: (p: unknown) => dashboard(p),
      listMerchants: () => listMerchants(),
      ordersList: (p: { range?: string }) => ordersList(p),
      customersList: (p: unknown) => customersList(p),
      ownersList: (p: unknown) => ownersList(p),
    },
  };
});

import { AdminDashboard } from './AdminDashboard';
import { ADMIN_STRINGS as S } from './adminStrings';
import type { AdminMetrics, AdminMerchantSummary } from '../../lib/api';

const shop = (o: Partial<AdminMerchantSummary>): AdminMerchantSummary => ({
  id: 1, name: 'Shop', slug: 's', ownerName: 'Owner', ownerEmail: 'o@x.com', status: 'ACTIVE', currency: 'SGD',
  createdAt: '2026-01-01T00:00:00Z', productCount: 0, orderCount: 0, customerCount: 0, ordersLast30Days: 0,
  lastOrderAt: null, archivedAt: null, protectedFromDeletion: false, sales: 0, ...o });

// 5 shops: 3 active (one of them protected), 1 suspended, 1 deleted.
// active 3 + suspended 1 + deleted 1 = 5 total; protected (live) = 1.
const MERCHANTS: AdminMerchantSummary[] = [
  shop({ id: 1, name: 'Alpha', status: 'ACTIVE' }),
  shop({ id: 2, name: 'Bravo', status: 'ACTIVE', protectedFromDeletion: true }),
  shop({ id: 3, name: 'Charlie', status: 'ACTIVE' }),
  shop({ id: 4, name: 'Delta', status: 'SUSPENDED' }),
  shop({ id: 5, name: 'Echo', status: 'ARCHIVED', archivedAt: '2026-05-01T00:00:00Z' }),
];

const METRICS: AdminMetrics = {
  totalMerchants: 5, activeMerchants: 3, suspendedMerchants: 1, archivedMerchants: 1,
  totalOrders: 38, totalCustomers: 7, newMerchantsLast30Days: 0, owners: 4,
};

const DASHBOARD = {
  window: { range: 'today', fromDate: '', toDate: '', fromUtc: '', toUtc: '', previousFromUtc: null, previousToUtc: null },
  happened: {
    orders: { current: 3, previous: null }, sales: [], signUps: { current: 2, previous: null },
    signIns: { current: 0, previous: null }, stores: [], latestOrders: [],
    signedUpList: { total: 2, rows: [
      { userId: 1, name: 'Ann Lee', email: 'ann@x.com', shopId: 1, shopName: 'Alpha', signedUpAt: '2026-08-02T05:00:00Z' },
      { userId: 2, name: 'Bo Tan', email: 'bo@x.com', shopId: null, shopName: null, signedUpAt: '2026-08-02T04:00:00Z' },
    ] },
  },
  needsAction: [], dropOff: [],
  rightNow: { activeStores: 3, suspendedStores: 1, protectedStores: 1, ownersActive7Days: 0, ownersActive30Days: 0,
    activeStoreList: [], suspendedStoreList: [], protectedStoreList: [], ownersActive7List: [], ownersActive30List: [] },
  timingsMs: {},
};

beforeEach(() => {
  cleanup();
  mockMatchMedia(false);
  dashboard.mockReset().mockResolvedValue(DASHBOARD);
  listMerchants.mockReset().mockResolvedValue(MERCHANTS);
  // All orders returns 38; any narrower range returns 3 (the period count).
  ordersList.mockReset().mockImplementation((p) => Promise.resolve({
    content: [], totalElements: p?.range === 'all' ? 38 : 3, totalPages: 1, statusCounts: {},
  }));
  customersList.mockReset().mockResolvedValue({ content: [], totalElements: 2, totalPages: 1, page: 1, totalCustomers: 7 });
  ownersList.mockReset().mockResolvedValue({ content: [], totalElements: 4, totalPages: 1, page: 1 });
});

function renderDash() {
  render(<MemoryRouter><AdminDashboard onOpenStore={vi.fn()} metrics={METRICS} /></MemoryRouter>);
}

async function openTile(user: ReturnType<typeof userEvent.setup>, name: string | RegExp) {
  const tile = await screen.findByRole('button', { name });
  await user.click(tile);
  return tile;
}

describe('every admin tile opens a list whose total equals the tile number', () => {
  it('Active shops tile (3) opens the shops list showing 3', async () => {
    const user = userEvent.setup();
    renderDash();
    await openTile(user, new RegExp(`${S.rightNow.activeStores}: 3`));
    expect(await screen.findByText(S.shops.count(3))).toBeTruthy();
  });

  it('Suspended tile (1) opens the shops list showing 1', async () => {
    const user = userEvent.setup();
    renderDash();
    await openTile(user, new RegExp(`${S.rightNow.suspendedStores}: 1`));
    expect(await screen.findByText(S.shops.count(1))).toBeTruthy();
  });

  it('Protected tile (1) opens the shops list showing 1, counting only the live protected shop', async () => {
    const user = userEvent.setup();
    renderDash();
    await openTile(user, new RegExp(`${S.rightNow.protectedStores}: 1`));
    expect(await screen.findByText(S.shops.count(1))).toBeTruthy();
    expect(await screen.findByText('Bravo')).toBeTruthy(); // the live protected shop
  });

  it('Shops tile (5) opens the full shops list showing 5', async () => {
    const user = userEvent.setup();
    renderDash();
    await openTile(user, new RegExp(`${S.totals.merchants}: 5`));
    expect(await screen.findByText(S.shops.count(5))).toBeTruthy();
  });

  it('Deleted tile (1) opens the deleted list showing 1', async () => {
    const user = userEvent.setup();
    renderDash();
    await openTile(user, new RegExp(`${S.totals.archived}: 1`));
    expect(await screen.findByText(S.deleted.count(1))).toBeTruthy();
    expect(await screen.findByText('Echo')).toBeTruthy(); // the archived shop
  });

  it('Orders tile (38, all time) opens all orders showing 38', async () => {
    const user = userEvent.setup();
    renderDash();
    await openTile(user, new RegExp(`${S.totals.orders}: 38`));
    expect(await screen.findByText(S.ordersList.count(38))).toBeTruthy();
    await waitFor(() => expect(ordersList).toHaveBeenCalledWith(expect.objectContaining({ range: 'all' })));
  });

  it('Customers tile (7) opens the customers list showing 7 customers', async () => {
    const user = userEvent.setup();
    renderDash();
    await openTile(user, new RegExp(`${S.totals.customers}: 7`));
    expect(await screen.findByText(S.customersList.customerTotal(7))).toBeTruthy();
  });

  it('Owners tile (4) opens the owners list showing 4', async () => {
    const user = userEvent.setup();
    renderDash();
    await openTile(user, new RegExp(`${S.totals.owners}: 4`));
    expect(await screen.findByText(S.ownersList.count(4))).toBeTruthy();
  });

  it('What happened Signed up tile (2) opens a list of the 2 people', async () => {
    const user = userEvent.setup();
    renderDash();
    await openTile(user, new RegExp(`${S.happened.signUps}: 2`));
    expect(await screen.findByText('ann@x.com')).toBeTruthy();
    expect(screen.getByText('bo@x.com')).toBeTruthy();
    expect(screen.queryByText(/more/)).toBeNull(); // all 2 shown, so no "+N more"
  });

  it('What happened Orders tile (3, period) opens the period orders showing 3', async () => {
    const user = userEvent.setup();
    renderDash();
    await openTile(user, new RegExp(`^${S.happened.orders}: 3$`));
    expect(await screen.findByText(S.ordersList.count(3))).toBeTruthy();
    await waitFor(() => expect(ordersList).toHaveBeenCalledWith(expect.objectContaining({ range: 'today' })));
  });
});
