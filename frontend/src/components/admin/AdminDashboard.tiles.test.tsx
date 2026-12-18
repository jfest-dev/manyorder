// @vitest-environment jsdom
import { MemoryRouter } from 'react-router-dom';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, cleanup, within, waitFor } from '@testing-library/react';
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
  rightNow: { activeStores: 2, suspendedStores: 0, protectedStores: 0, ownersActive7Days: 0, ownersActive30Days: 0,
    activeStoreList: [], suspendedStoreList: [], protectedStoreList: [], ownersActive7List: [], ownersActive30List: [] },
  timingsMs: {},
};
const METRICS: AdminMetrics = { totalMerchants: 2, activeMerchants: 2, suspendedMerchants: 0, archivedMerchants: 0, totalOrders: 0, totalCustomers: 7, newMerchantsLast30Days: 0 } as AdminMetrics;

beforeEach(() => {
  cleanup(); mockMatchMedia(false);
  dashboard.mockReset().mockResolvedValue(DASHBOARD);
});

describe('AdminDashboard tiles share one look and lay out as a grid', () => {
  it('a clickable tile uses the shared card box (card padding and radius tokens) in a 16-gap equal-width grid', async () => {
    render(<MemoryRouter><AdminDashboard onOpenStore={vi.fn()} metrics={METRICS} /></MemoryRouter>);
    const activeBtn = await screen.findByRole('button', { name: new RegExp(`${S.rightNow.activeStores}: 2`) });

    // The tile now uses the shared stat-card tokens (merchant and admin match).
    expect(activeBtn.style.padding).toBe('var(--card-padding)');
    expect(activeBtn.style.borderRadius).toBe('var(--card-radius)');

    // The row is an equal-width grid with a 16 gap.
    const grid = activeBtn.parentElement as HTMLElement;
    expect(grid.style.display).toBe('grid');
    expect(grid.style.gap).toBe('16px');
    expect(grid.style.gridTemplateColumns).toContain('minmax(160px');

    // Label on top, value below (label comes first in the DOM).
    const label = within(activeBtn).getByText(S.rightNow.activeStores);
    const value = within(activeBtn).getByText('2');
    expect(label.compareDocumentPosition(value) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('a static What happened tile uses the same box and grid as a clickable tile', async () => {
    render(<MemoryRouter><AdminDashboard onOpenStore={vi.fn()} metrics={METRICS} /></MemoryRouter>);
    const heading = await screen.findByText(S.happened.title);
    const panel = heading.closest('section') as HTMLElement;
    const grid = [...panel.querySelectorAll('div')].find((d) => (d as HTMLElement).style.display === 'grid') as HTMLElement;
    expect(grid).toBeTruthy();
    expect(grid.style.gap).toBe('16px');
    expect(grid.style.gridTemplateColumns).toContain('minmax(160px');
    const firstTile = grid.firstElementChild as HTMLElement;
    expect(firstTile.style.padding).toBe('var(--card-padding)');
  });
});

describe('AdminDashboard groups the top tiles under a Summary title', () => {
  it('shows the Summary heading in a panel like What happened, with no note under it', async () => {
    render(<MemoryRouter><AdminDashboard onOpenStore={vi.fn()} metrics={METRICS} /></MemoryRouter>);
    const summary = await screen.findByRole('heading', { name: S.summary.title });
    const panel = summary.closest('section') as HTMLElement;
    // Same panel look as What happened: the shared card padding.
    expect(panel.style.padding).toBe('var(--card-padding)');
    // The title sits straight above the tiles with no grey line between them.
    expect(summary.style.marginBottom).toBe('16px');
    expect(summary.nextElementSibling?.tagName).not.toBe('P');
    // Both tile rows live inside this panel: a live count and a totals tile.
    expect(within(panel).getByRole('button', { name: new RegExp(`^${S.rightNow.activeStores}: 2$`) })).toBeTruthy();
    expect(within(panel).getByRole('button', { name: new RegExp(`^${S.totals.merchants}: 2$`) })).toBeTruthy();
  });

  it('labels the totals Orders tile "Total orders" while What happened keeps "Orders"', async () => {
    expect(S.totals.orders).toBe('Total orders');
    expect(S.happened.orders).toBe('Orders');
    render(<MemoryRouter><AdminDashboard onOpenStore={vi.fn()} metrics={METRICS} /></MemoryRouter>);
    // Totals tile: new visible label and matching aria-label.
    const totalOrders = await screen.findByRole('button', { name: new RegExp(`^${S.totals.orders}: 0$`) });
    expect(within(totalOrders).getByText('Total orders')).toBeTruthy();
    // What happened Orders tile keeps the plain "Orders" label, a distinct tile.
    const happenedOrders = screen.getByRole('button', { name: new RegExp(`^${S.happened.orders}: 0$`) });
    expect(happenedOrders).not.toBe(totalOrders);
    expect(within(happenedOrders).getByText('Orders')).toBeTruthy();
  });

  it('shows nothing then stat, chart and list skeletons while first loading, never the loading text', async () => {
    dashboard.mockReset().mockReturnValue(new Promise(() => {})); // never resolves
    const { container } = render(<MemoryRouter><AdminDashboard onOpenStore={vi.fn()} metrics={METRICS} /></MemoryRouter>);
    expect(container.querySelector('.mo-skeleton')).toBeNull();
    await waitFor(() => expect(container.querySelector('.mo-skeleton')).toBeTruthy());
    expect(screen.queryByText('Loading…')).toBeNull();
  });
});
