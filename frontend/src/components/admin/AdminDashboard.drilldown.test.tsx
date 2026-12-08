// @vitest-environment jsdom
import { MemoryRouter } from 'react-router-dom';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, cleanup, fireEvent, waitFor, within } from '@testing-library/react';
import { mockMatchMedia } from '../../test-utils/matchMedia';

const dashboard = vi.fn();
const listMerchants = vi.fn();
const customersList = vi.fn();
vi.mock('../../lib/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../lib/api')>();
  return { ...actual, adminApi: { ...actual.adminApi, dashboard: (p: unknown) => dashboard(p), listMerchants: () => listMerchants(), customersList: () => customersList() } };
});

import userEvent from '@testing-library/user-event';
import { AdminDashboard } from './AdminDashboard';
import { resolveRange } from '../../lib/dateRange';
import type { AdminMetrics, AdminMerchantSummary } from '../../lib/api';

const DASHBOARD = {
  window: { range: 'today', fromDate: '', toDate: '', fromUtc: '', toUtc: '', previousFromUtc: null, previousToUtc: null },
  happened: { orders: { current: 0, previous: null }, sales: [], signUps: { current: 0, previous: null }, signIns: { current: 0, previous: null }, stores: [], latestOrders: [] },
  needsAction: [], dropOff: [],
  rightNow: { activeStores: 2, suspendedStores: 0, protectedStores: 0, ownersActive7Days: 0, ownersActive30Days: 0,
    activeStoreList: [], suspendedStoreList: [], protectedStoreList: [], ownersActive7List: [], ownersActive30List: [] },
  timingsMs: {},
};
const METRICS: AdminMetrics = { totalMerchants: 2, activeMerchants: 2, suspendedMerchants: 0, archivedMerchants: 0, totalOrders: 0, totalCustomers: 7, newMerchantsLast30Days: 0 } as AdminMetrics;
const shop = (o: Partial<AdminMerchantSummary>): AdminMerchantSummary => ({
  id: 1, name: 'Shop', slug: 's', ownerName: 'Owner', ownerEmail: 'o@x.com', status: 'ACTIVE', currency: 'SGD',
  createdAt: '', productCount: 0, orderCount: 0, customerCount: 0, ordersLast30Days: 0, lastOrderAt: null, archivedAt: null, protectedFromDeletion: false, sales: 0, ...o });
const MERCHANTS = [shop({ id: 1, name: 'Alpha', customerCount: 3 }), shop({ id: 2, name: 'Beta', customerCount: 4 })];

const CUSTOMERS_PAGE = {
  content: [{ shopId: 1, shopName: 'Alpha', customerCount: 3 }, { shopId: 2, shopName: 'Beta', customerCount: 4 }],
  totalElements: 2, totalPages: 1, page: 1, totalCustomers: 7,
};

beforeEach(() => {
  cleanup(); mockMatchMedia(false);
  dashboard.mockReset().mockResolvedValue(DASHBOARD);
  listMerchants.mockReset().mockResolvedValue(MERCHANTS);
  customersList.mockReset().mockResolvedValue(CUSTOMERS_PAGE);
});

describe('AdminDashboard tile drill-downs', () => {
  it('the Customers tile lists shops with a customer count and no personal data', async () => {
    render(<MemoryRouter><AdminDashboard onOpenStore={vi.fn()} metrics={METRICS} /></MemoryRouter>);
    await screen.findByRole('button', { name: /Customers: 7/ });
    fireEvent.click(screen.getByRole('button', { name: /Customers: 7/ }));
    await waitFor(() => expect(screen.getByText('3 customers')).toBeTruthy());
    expect(screen.getByText('4 customers')).toBeTruthy();
    // Shops are named; no customer name, email or phone is shown.
    expect(screen.getAllByText('Alpha').length).toBeGreaterThan(0);
    expect(screen.queryByText(/@/)).toBeNull();
  });

  it('uses the shared date range control and loads the default Today range', async () => {
    render(<MemoryRouter><AdminDashboard onOpenStore={vi.fn()} metrics={METRICS} /></MemoryRouter>);
    expect(await screen.findByRole('button', { name: 'Date range' })).toBeTruthy();
    await waitFor(() => expect(dashboard).toHaveBeenCalledWith({ range: 'today' }));
  });

  it('sends Last month as a custom range (the dashboard backend has no last_month)', async () => {
    const user = userEvent.setup();
    render(<MemoryRouter><AdminDashboard onOpenStore={vi.fn()} metrics={METRICS} /></MemoryRouter>);
    await user.click(await screen.findByRole('button', { name: 'Date range' }));
    await user.click(screen.getByRole('menuitemradio', { name: 'Last month' }));
    const expected = resolveRange({ preset: 'last_month', from: '', to: '' });
    await waitFor(() => expect(dashboard).toHaveBeenCalledWith({ range: 'custom', from: expected.from, to: expected.to }));
  });

  it('the Sales tile shows a plain 0 (not a dash) when there are no sales in the range', async () => {
    render(<MemoryRouter><AdminDashboard onOpenStore={vi.fn()} metrics={METRICS} /></MemoryRouter>);
    // The "What happened" panel renders once the dashboard data loads.
    const label = await screen.findByText('Sales');
    const tile = label.parentElement as HTMLElement; // the tile: label row + metric row
    expect(within(tile).getByText('0')).toBeTruthy();
    expect(within(tile).queryByText('-')).toBeNull();
  });

  it('the Shops tile opens the searchable shops list', async () => {
    render(<MemoryRouter><AdminDashboard onOpenStore={vi.fn()} metrics={METRICS} /></MemoryRouter>);
    await screen.findByRole('button', { name: /Shops: 2/ });
    fireEvent.click(screen.getByRole('button', { name: /Shops: 2/ }));
    await waitFor(() => expect(screen.getByLabelText('Search shops')).toBeTruthy());
  });
});
