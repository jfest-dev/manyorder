// @vitest-environment jsdom
import { MemoryRouter } from 'react-router-dom';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { mockMatchMedia } from '../../test-utils/matchMedia';

// An older backend (or the deploy gap where the frontend is live a few minutes before
// the backend) returns the admin payloads WITHOUT the Part B1 fields: the dashboard has
// no happened.signedUpList, and a merchant row has no sales. The API layer fills those in
// where the data enters, so the Signed up list and the Merchants table still render
// instead of crashing to a blank page. These tests feed replies missing the fields
// through the real adminApi (fetch stubbed) so the defaults are exercised end to end.

import { AdminDashboard } from './AdminDashboard';
import { MerchantsList } from './MerchantsList';
import { ADMIN_STRINGS as S } from './adminStrings';
import { formatMoney } from '../../lib/currency';
import type { AdminMetrics } from '../../lib/api';

const METRICS: AdminMetrics = {
  totalMerchants: 0, activeMerchants: 0, suspendedMerchants: 0, archivedMerchants: 0,
  totalOrders: 0, totalCustomers: 0, newMerchantsLast30Days: 0, owners: 0,
};

// A complete dashboard reply EXCEPT happened.signedUpList, which an older backend omits.
const DASHBOARD_NO_SIGNEDUP = {
  window: { range: 'today', fromDate: '', toDate: '', fromUtc: '', toUtc: '', previousFromUtc: null, previousToUtc: null },
  happened: {
    orders: { current: 0, previous: null }, sales: [], signUps: { current: 0, previous: null },
    signIns: { current: 0, previous: null }, stores: [], latestOrders: [],
    // signedUpList deliberately absent
  },
  needsAction: [],
  // A non-empty funnel so its own identical empty text does not also match the assertion.
  dropOff: [{ step: 'signed_up', count: 5, stuck: [] }, { step: 'verified', count: 2, stuck: [] }],
  rightNow: { activeStores: 0, suspendedStores: 0, protectedStores: 0, ownersActive7Days: 0, ownersActive30Days: 0,
    activeStoreList: [], suspendedStoreList: [], protectedStoreList: [], ownersActive7List: [], ownersActive30List: [] },
  timingsMs: {},
};

// A merchant row as an older backend returns it: no sales field.
const MERCHANT_NO_SALES = {
  id: 1, name: 'Kiri Brew', slug: 'kiri', ownerName: 'Owner', ownerEmail: 'owner@x.com',
  status: 'ACTIVE', currency: 'SGD', createdAt: '2026-07-07T09:00:00',
  productCount: 0, orderCount: 0, customerCount: 0, ordersLast30Days: 0,
  lastOrderAt: null, archivedAt: null, protectedFromDeletion: false,
  // sales deliberately absent
};
const MERCHANTS_PAGE_NO_SALES = { content: [MERCHANT_NO_SALES], totalElements: 1, totalPages: 1, page: 1 };

function jsonOk(body: unknown) {
  return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve(body) } as Response);
}

beforeEach(() => {
  mockMatchMedia(false); // desktop
  vi.stubGlobal('fetch', vi.fn((input: RequestInfo | URL) => {
    const url = String(input);
    if (url.includes('/admin/metrics/dashboard')) return jsonOk(DASHBOARD_NO_SIGNEDUP);
    if (url.includes('/admin/merchants/business-types')) return jsonOk([]);
    if (url.includes('/admin/merchants/search')) return jsonOk(MERCHANTS_PAGE_NO_SALES);
    return jsonOk({});
  }));
});

afterEach(() => { vi.unstubAllGlobals(); cleanup(); });

describe('admin screens tolerate a reply without the Part B1 fields', () => {
  it('Signed up list renders its empty state when the reply has no signedUpList', async () => {
    const user = userEvent.setup();
    render(<MemoryRouter><AdminDashboard onOpenStore={vi.fn()} metrics={METRICS} /></MemoryRouter>);

    // The dashboard loaded and the Signed up tile is clickable (no crash on the missing field).
    const tile = await screen.findByRole('button', { name: `${S.happened.signUps}: 0` });
    await user.click(tile);

    // The list fell back to the empty state rather than throwing on an absent total/rows.
    expect(screen.getByText(S.happened.signedUpEmpty)).toBeTruthy();
  });

  it('Merchants table shows a zero Sales cell when the reply has no sales', async () => {
    render(<MerchantsList onView={vi.fn()} onToggleSuspend={vi.fn()} busyId={null} reloadToken={0} />);

    // The row rendered; the Sales cell is the defaulted 0 in the store currency, not a crash.
    expect(await screen.findByText('Kiri Brew')).toBeTruthy();
    expect(screen.getByRole('cell', { name: formatMoney(0, 'SGD') })).toBeTruthy();
  });
});
