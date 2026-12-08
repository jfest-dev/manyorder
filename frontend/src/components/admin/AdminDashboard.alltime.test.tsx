// @vitest-environment jsdom
import { MemoryRouter } from 'react-router-dom';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, cleanup, waitFor, within } from '@testing-library/react';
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

const DASHBOARD = {
  window: { range: 'all', fromDate: '1970-01-01', toDate: '2026-12-08', fromUtc: '', toUtc: '', previousFromUtc: null, previousToUtc: null },
  happened: {
    orders: { current: 3, previous: null }, sales: [], signUps: { current: 2, previous: null },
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
});

describe('Admin dashboard: All time range', () => {
  it('offers All time and requests range=all when picked, showing no date', async () => {
    const user = userEvent.setup();
    render(<MemoryRouter><AdminDashboard onOpenStore={vi.fn()} metrics={METRICS} /></MemoryRouter>);
    await screen.findByRole('button', { name: 'Date range' });

    await user.click(screen.getByRole('button', { name: 'Date range' }));
    const option = await screen.findByRole('menuitemradio', { name: 'All time' });
    await user.click(option);

    // The dashboard is fetched with the all range, not a custom from/to.
    await waitFor(() => expect(dashboard).toHaveBeenCalledWith({ range: 'all' }));

    // The trigger reads "All time" and never a resolved 1970 date.
    const trigger = screen.getByRole('button', { name: 'Date range' });
    expect(within(trigger).getByText('All time')).toBeTruthy();
    expect(trigger.textContent).not.toContain('1970');
  });

  it('shows no trend arrows when the previous period is null', async () => {
    const user = userEvent.setup();
    render(<MemoryRouter><AdminDashboard onOpenStore={vi.fn()} metrics={METRICS} /></MemoryRouter>);
    await user.click(await screen.findByRole('button', { name: 'Date range' }));
    await user.click(await screen.findByRole('menuitemradio', { name: 'All time' }));
    await screen.findByText(S.happened.title);
    // The "vs before" comparison text only renders with a previous value.
    expect(screen.queryByText(new RegExp(S.happened.vsBefore))).toBeNull();
  });
});
