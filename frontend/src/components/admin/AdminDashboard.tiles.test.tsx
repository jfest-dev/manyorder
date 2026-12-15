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
