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
  happened: { orders: { current: 0, previous: null }, sales: [], signUps: { current: 0, previous: null }, signIns: { current: 0, previous: null }, stores: [], latestOrders: [] },
  needsAction: [], dropOff: [],
  rightNow: { activeStores: 0, suspendedStores: 0, protectedStores: 0, ownersActive7Days: 0, ownersActive30Days: 0,
    activeStoreList: [], suspendedStoreList: [], protectedStoreList: [], ownersActive7List: [], ownersActive30List: [] },
  timingsMs: {},
};
const METRICS: AdminMetrics = { totalMerchants: 0, activeMerchants: 0, suspendedMerchants: 0, archivedMerchants: 0, totalOrders: 0, totalCustomers: 0, newMerchantsLast30Days: 0 } as AdminMetrics;

beforeEach(() => {
  cleanup(); mockMatchMedia(false);
  dashboard.mockReset().mockResolvedValue(DASHBOARD);
});

describe('AdminDashboard panel layout', () => {
  it('a panel uses the shared card padding and keeps 16 from its title to the content', async () => {
    render(<MemoryRouter><AdminDashboard onOpenStore={vi.fn()} metrics={METRICS} /></MemoryRouter>);
    const title = await screen.findByRole('heading', { name: S.happened.title });
    const panel = title.closest('section') as HTMLElement;
    expect(panel.style.padding).toBe('var(--card-padding)');
    expect(title.style.marginBottom).toBe('16px'); // title to content 16
    expect(title.style.marginTop).toBe('0px');
  });

  it('a sub-heading inside a panel has 24 above and 12 below, with no stray 18px', async () => {
    render(<MemoryRouter><AdminDashboard onOpenStore={vi.fn()} metrics={METRICS} /></MemoryRouter>);
    const shops = await screen.findByRole('heading', { name: S.happened.storesTitle });
    const latest = screen.getByRole('heading', { name: S.happened.latestTitle });
    expect(shops.style.marginTop).toBe('24px');
    expect(shops.style.marginBottom).toBe('12px');
    expect(latest.style.marginTop).toBe('24px');
    expect(latest.style.marginBottom).toBe('12px');
  });
});
