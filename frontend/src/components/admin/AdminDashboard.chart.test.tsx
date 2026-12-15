// @vitest-environment jsdom
import { MemoryRouter } from 'react-router-dom';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, cleanup, within } from '@testing-library/react';
import { mockMatchMedia } from '../../test-utils/matchMedia';

const dashboard = vi.fn();
vi.mock('../../lib/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../lib/api')>();
  return { ...actual, adminApi: { ...actual.adminApi, dashboard: (p: unknown) => dashboard(p) } };
});

import { AdminDashboard } from './AdminDashboard';
import type { AdminMetrics } from '../../lib/api';

const BASE = {
  window: { range: 'today', fromDate: '', toDate: '', fromUtc: '', toUtc: '', previousFromUtc: null, previousToUtc: null },
  happened: { orders: { current: 0, previous: null }, sales: [], signUps: { current: 0, previous: null }, signIns: { current: 0, previous: null }, stores: [], latestOrders: [] },
  needsAction: [], dropOff: [],
  rightNow: { activeStores: 0, suspendedStores: 0, protectedStores: 0, ownersActive7Days: 0, ownersActive30Days: 0,
    activeStoreList: [], suspendedStoreList: [], protectedStoreList: [], ownersActive7List: [], ownersActive30List: [] },
  timingsMs: {},
};
const METRICS: AdminMetrics = { totalMerchants: 0, activeMerchants: 0, suspendedMerchants: 0, archivedMerchants: 0, totalOrders: 0, totalCustomers: 0, newMerchantsLast30Days: 0 } as AdminMetrics;

beforeEach(() => { cleanup(); mockMatchMedia(false); });

describe('AdminDashboard Sign-ups and orders chart', () => {
  it('draws a two-series chart with a legend when a daily series is present', async () => {
    dashboard.mockResolvedValue({ ...BASE, daily: [
      { date: '2026-09-10', orders: 2, signUps: 1 },
      { date: '2026-09-11', orders: 3, signUps: 0 },
      { date: '2026-09-12', orders: 1, signUps: 2 },
    ] });
    render(<MemoryRouter><AdminDashboard onOpenStore={vi.fn()} metrics={METRICS} /></MemoryRouter>);

    const heading = await screen.findByRole('heading', { name: 'Sign-ups and orders' });
    // The chart Card wraps the heading, the SVG and the legend.
    const card = heading.parentElement?.parentElement as HTMLElement;
    expect(within(card).getByRole('img', { name: /Sign-ups and orders over time/ })).toBeTruthy();
    // Two series, so the legend shows both labels (scoped to the chart card; "Orders" also
    // appears as a stat-tile label elsewhere on the page).
    expect(within(card).getByText('Orders')).toBeTruthy();
    expect(within(card).getByText('Sign-ups')).toBeTruthy();
  });

  it('shows the quiet note instead of the chart when there is no daily series', async () => {
    dashboard.mockResolvedValue({ ...BASE, daily: [] });
    render(<MemoryRouter><AdminDashboard onOpenStore={vi.fn()} metrics={METRICS} /></MemoryRouter>);

    expect(await screen.findByRole('heading', { name: 'Sign-ups and orders' })).toBeTruthy();
    expect(screen.getByText(/Pick a range of 400 days or fewer/)).toBeTruthy();
    expect(screen.queryByRole('img', { name: /Sign-ups and orders over time/ })).toBeNull();
  });
});
