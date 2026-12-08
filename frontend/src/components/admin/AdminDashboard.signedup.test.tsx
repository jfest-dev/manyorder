// @vitest-environment jsdom
import { MemoryRouter } from 'react-router-dom';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';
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

const SIGNED_UP = {
  total: 3,
  rows: [
    { userId: 1, name: 'Ann Lee', email: 'ann@x.com', shopId: 10, shopName: 'Ann Shop', signedUpAt: '2026-08-02T05:00:00Z' },
    { userId: 2, name: 'Bo Tan', email: 'bo@x.com', shopId: null, shopName: null, signedUpAt: '2026-08-02T04:00:00Z' },
  ],
};
const DASHBOARD = {
  window: { range: 'today', fromDate: '', toDate: '', fromUtc: '', toUtc: '', previousFromUtc: null, previousToUtc: null },
  happened: {
    orders: { current: 0, previous: null }, sales: [], signUps: { current: 3, previous: null },
    signIns: { current: 0, previous: null }, stores: [], latestOrders: [], signedUpList: SIGNED_UP,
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

describe('What happened: clickable Signed up tile', () => {
  it('opens a list of who signed up, with email, shop and a more line', async () => {
    const user = userEvent.setup();
    const onOpenStore = vi.fn();
    render(<MemoryRouter><AdminDashboard onOpenStore={onOpenStore} metrics={METRICS} /></MemoryRouter>);
    const tile = await screen.findByRole('button', { name: `${S.happened.signUps}: 3` });
    expect(tile.getAttribute('aria-expanded')).toBe('false');

    await user.click(tile);
    expect(tile.getAttribute('aria-expanded')).toBe('true');
    // The two newest rows show name, email, and a shop link or "No shop yet".
    expect(screen.getByText('ann@x.com')).toBeTruthy();
    expect(screen.getByText('bo@x.com')).toBeTruthy();
    expect(screen.getByText(S.happened.signedUpNoShop)).toBeTruthy();
    // Total 3 with 2 rows shown leaves a "+1 more" line.
    expect(screen.getByText('+1 more')).toBeTruthy();

    // A row with a shop opens it.
    await user.click(screen.getByRole('button', { name: 'Ann Shop' }));
    expect(onOpenStore).toHaveBeenCalledWith(10);
  });

  it('shows the empty text when nobody signed up in the period', async () => {
    const user = userEvent.setup();
    dashboard.mockResolvedValue({
      ...DASHBOARD,
      // A non-empty funnel so its own identical empty text does not also appear.
      dropOff: [{ step: 'signed_up', count: 5, stuck: [] }, { step: 'verified', count: 2, stuck: [] }],
      happened: { ...DASHBOARD.happened, signUps: { current: 0, previous: null }, signedUpList: { total: 0, rows: [] } },
    });
    render(<MemoryRouter><AdminDashboard onOpenStore={vi.fn()} metrics={METRICS} /></MemoryRouter>);
    await user.click(await screen.findByRole('button', { name: `${S.happened.signUps}: 0` }));
    expect(screen.getByText(S.happened.signedUpEmpty)).toBeTruthy();
  });
});
