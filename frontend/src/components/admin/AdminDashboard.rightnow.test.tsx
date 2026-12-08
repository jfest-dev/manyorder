// @vitest-environment jsdom
import { MemoryRouter } from 'react-router-dom';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';
import { mockMatchMedia } from '../../test-utils/matchMedia';

const dashboard = vi.fn();
vi.mock('../../lib/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../lib/api')>();
  return { ...actual, adminApi: { ...actual.adminApi, dashboard: (p: unknown) => dashboard(p) } };
});

import { AdminDashboard } from './AdminDashboard';
import { ADMIN_STRINGS as S } from './adminStrings';
import type { AdminMetrics } from '../../lib/api';

const DASHBOARD = {
  window: { range: 'today', fromDate: '', toDate: '', fromUtc: '', toUtc: '', previousFromUtc: null, previousToUtc: null },
  happened: { orders: { current: 0, previous: null }, sales: [], signUps: { current: 0, previous: null }, signIns: { current: 9, previous: null }, stores: [], latestOrders: [] },
  needsAction: [], dropOff: [],
  rightNow: { activeStores: 2, suspendedStores: 1, protectedStores: 0, ownersActive7Days: 4, ownersActive30Days: 6,
    activeStoreList: [], suspendedStoreList: [], protectedStoreList: [], ownersActive7List: [], ownersActive30List: [] },
  timingsMs: {},
};
const METRICS: AdminMetrics = { totalMerchants: 2, activeMerchants: 2, suspendedMerchants: 1, archivedMerchants: 0, totalOrders: 0, totalCustomers: 0, newMerchantsLast30Days: 0 } as AdminMetrics;

beforeEach(() => {
  cleanup(); mockMatchMedia(false);
  dashboard.mockReset().mockResolvedValue(DASHBOARD);
});

describe('Right now row: the two fixed-window tiles are gone', () => {
  it('shows only Active shops, Suspended and Protected, not the signed-in week/month tiles', async () => {
    render(<MemoryRouter><AdminDashboard onOpenStore={vi.fn()} metrics={METRICS} /></MemoryRouter>);
    await screen.findByRole('button', { name: new RegExp(`${S.rightNow.activeStores}: 2`) });

    expect(screen.getByRole('button', { name: new RegExp(`${S.rightNow.suspendedStores}: 1`) })).toBeTruthy();
    expect(screen.getByRole('button', { name: new RegExp(`${S.rightNow.protectedStores}: 0`) })).toBeTruthy();
    // The removed tiles and their drill-downs are gone.
    expect(screen.queryByText('Signed in this week')).toBeNull();
    expect(screen.queryByText('Signed in this month')).toBeNull();
  });

  it('keeps the date-filtered "Signed in" count in What happened', async () => {
    render(<MemoryRouter><AdminDashboard onOpenStore={vi.fn()} metrics={METRICS} /></MemoryRouter>);
    // The signed-in number still lives in the What happened panel (it respects the date filter).
    expect(await screen.findByText(S.happened.signIns)).toBeTruthy();
    expect(screen.getByText('9')).toBeTruthy();
  });
});
