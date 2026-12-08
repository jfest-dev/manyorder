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

const DASHBOARD = {
  window: { range: 'today', fromDate: '', toDate: '', fromUtc: '', toUtc: '', previousFromUtc: null, previousToUtc: null },
  happened: {
    orders: { current: 0, previous: null }, sales: [], signUps: { current: 0, previous: null },
    signIns: { current: 0, previous: null }, stores: [], latestOrders: [],
  },
  needsAction: [], dropOff: [],
  rightNow: { activeStores: 0, suspendedStores: 0, protectedStores: 0, ownersActive7Days: 0, ownersActive30Days: 0,
    activeStoreList: [], suspendedStoreList: [], protectedStoreList: [], ownersActive7List: [], ownersActive30List: [] },
  timingsMs: {},
};
const METRICS: AdminMetrics = { totalMerchants: 0, activeMerchants: 0, suspendedMerchants: 0, archivedMerchants: 0, totalOrders: 0, totalCustomers: 0, newMerchantsLast30Days: 0 } as AdminMetrics;

beforeEach(() => {
  cleanup(); mockMatchMedia(false);
  dashboard.mockReset().mockResolvedValue(DASHBOARD);
  ordersList.mockReset().mockResolvedValue({ content: [], totalElements: 0, totalPages: 1, statusCounts: {} });
});

describe('What happened: View all orders', () => {
  it('opens the admin orders list from the View all orders link', async () => {
    const user = userEvent.setup();
    render(<MemoryRouter><AdminDashboard onOpenStore={vi.fn()} metrics={METRICS} /></MemoryRouter>);
    const link = await screen.findByRole('button', { name: S.happened.viewAllOrders });
    await user.click(link);
    // The drill-down mounts the existing admin orders list (its own search box appears),
    // and that list loads from the orders endpoint, not a new one.
    expect(await screen.findByPlaceholderText(S.ordersList.searchPlaceholder)).toBeTruthy();
    // The list fetches on a short debounce, so wait for the existing endpoint to be hit.
    await waitFor(() => expect(ordersList).toHaveBeenCalled());
  });
});
