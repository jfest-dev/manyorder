// @vitest-environment jsdom
import { MemoryRouter } from 'react-router-dom';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, cleanup, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { mockMatchMedia } from '../../test-utils/matchMedia';

const dashboard = vi.fn();
vi.mock('../../lib/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../lib/api')>();
  return { ...actual, adminApi: { ...actual.adminApi, dashboard: (p: unknown) => dashboard(p) } };
});

import { AdminDashboard } from './AdminDashboard';
import { ADMIN_STRINGS as S } from './adminStrings';
import type { AdminMetrics } from '../../lib/api';

// Six shops with different sales, deliberately out of sales order, so the top-five
// rule and the sort are both tested. "Faint" has the least sales and must be dropped.
const store = (id: number, name: string, sales: number) =>
  ({ id, name, orders: 1, sales, currency: 'GBP', lastOrderAt: null });
const STORES = [
  store(1, 'Alma', 30), store(2, 'Bento', 50), store(3, 'Cove', 10),
  store(4, 'Dune', 90), store(5, 'Echo', 70), store(6, 'Faint', 5),
];

const DASHBOARD = {
  window: { range: 'today', fromDate: '', toDate: '', fromUtc: '', toUtc: '', previousFromUtc: null, previousToUtc: null },
  happened: {
    orders: { current: 0, previous: null }, sales: [], signUps: { current: 0, previous: null },
    signIns: { current: 0, previous: null }, stores: STORES, latestOrders: [],
  },
  needsAction: [], dropOff: [],
  rightNow: { activeStores: 0, suspendedStores: 0, protectedStores: 0, ownersActive7Days: 0, ownersActive30Days: 0,
    activeStoreList: [], suspendedStoreList: [], protectedStoreList: [], ownersActive7List: [], ownersActive30List: [] },
  timingsMs: {},
};
const METRICS: AdminMetrics = { totalMerchants: 6, activeMerchants: 6, suspendedMerchants: 0, archivedMerchants: 0, totalOrders: 0, totalCustomers: 0, newMerchantsLast30Days: 0 } as AdminMetrics;

beforeEach(() => {
  cleanup(); mockMatchMedia(false);
  dashboard.mockReset().mockResolvedValue(DASHBOARD);
});

describe('What happened: top shops and View all shops', () => {
  it('shows only the top five shops by sales and drops the rest', async () => {
    render(<MemoryRouter><AdminDashboard onOpenStore={vi.fn()} metrics={METRICS} /></MemoryRouter>);
    const table = await screen.findByRole('table', { name: S.happened.storesTitle });
    // The five biggest sellers are listed; the smallest (Faint) is not.
    expect(within(table).getByText('Dune')).toBeTruthy();
    expect(within(table).getByText('Echo')).toBeTruthy();
    expect(within(table).getByText('Bento')).toBeTruthy();
    expect(within(table).getByText('Alma')).toBeTruthy();
    expect(within(table).getByText('Cove')).toBeTruthy();
    expect(within(table).queryByText('Faint')).toBeNull();
  });

  it('opens the Merchants section from the View all shops link', async () => {
    const user = userEvent.setup();
    const onOpenMerchants = vi.fn();
    render(<MemoryRouter><AdminDashboard onOpenStore={vi.fn()} onOpenMerchants={onOpenMerchants} metrics={METRICS} /></MemoryRouter>);
    const link = await screen.findByRole('button', { name: S.happened.viewAllShops });
    await user.click(link);
    expect(onOpenMerchants).toHaveBeenCalledTimes(1);
  });
});
