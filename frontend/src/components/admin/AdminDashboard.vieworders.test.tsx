// @vitest-environment jsdom
import { MemoryRouter } from 'react-router-dom';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, cleanup, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { mockMatchMedia } from '../../test-utils/matchMedia';

const dashboard = vi.fn();
const ordersList = vi.fn();
vi.mock('../../lib/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../lib/api')>();
  return {
    ...actual,
    adminApi: { ...actual.adminApi, dashboard: (p: unknown) => dashboard(p), ordersList: (p: unknown) => ordersList(p) },
  };
});

import { AdminDashboard } from './AdminDashboard';
import { ADMIN_STRINGS as S } from './adminStrings';
import type { AdminMetrics } from '../../lib/api';

// Distinct counts so the two Orders tiles (period under What happened, all-time in Totals)
// have different accessible names.
const DASHBOARD = {
  window: { range: 'today', fromDate: '', toDate: '', fromUtc: '', toUtc: '', previousFromUtc: null, previousToUtc: null },
  happened: {
    orders: { current: 3, previous: null }, sales: [], signUps: { current: 0, previous: null },
    signIns: { current: 0, previous: null }, stores: [], latestOrders: [],
  },
  needsAction: [], dropOff: [],
  rightNow: { activeStores: 0, suspendedStores: 0, protectedStores: 0, ownersActive7Days: 0, ownersActive30Days: 0,
    activeStoreList: [], suspendedStoreList: [], protectedStoreList: [], ownersActive7List: [], ownersActive30List: [] },
  timingsMs: {},
};
const METRICS: AdminMetrics = { totalMerchants: 0, activeMerchants: 0, suspendedMerchants: 0, archivedMerchants: 0, totalOrders: 38, totalCustomers: 0, newMerchantsLast30Days: 0, owners: 0 } as AdminMetrics;

beforeEach(() => {
  cleanup(); mockMatchMedia(false);
  dashboard.mockReset().mockResolvedValue(DASHBOARD);
  ordersList.mockReset().mockResolvedValue({ content: [], totalElements: 0, totalPages: 1, statusCounts: {} });
});

describe('What happened and Totals: the two Orders tiles open different lists', () => {
  it('the period Orders tile opens the orders list for the selected period, titled with it', async () => {
    const user = userEvent.setup();
    render(<MemoryRouter><AdminDashboard onOpenStore={vi.fn()} metrics={METRICS} /></MemoryRouter>);
    await user.click(await screen.findByRole('button', { name: `${S.happened.orders}: 3` }));
    expect(await screen.findByPlaceholderText(S.ordersList.searchPlaceholder)).toBeTruthy();
    // Titled with the period (default Today), and loaded for that range (not all time).
    expect(screen.getByText(S.ordersList.titlePeriod('Today'))).toBeTruthy();
    await waitFor(() => expect(ordersList).toHaveBeenCalledWith(expect.objectContaining({ range: 'today' })));
  });

  it('the Totals Orders tile opens all orders, ignoring the dashboard range', async () => {
    const user = userEvent.setup();
    render(<MemoryRouter><AdminDashboard onOpenStore={vi.fn()} metrics={METRICS} /></MemoryRouter>);
    await user.click(await screen.findByRole('button', { name: `${S.totals.orders}: 38` }));
    expect(await screen.findByText(S.ordersList.titleAll)).toBeTruthy();
    await waitFor(() => expect(ordersList).toHaveBeenCalledWith(expect.objectContaining({ range: 'all' })));
  });
});
