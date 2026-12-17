// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, cleanup, within } from '@testing-library/react';

const listMock = vi.fn();
vi.mock('../../lib/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../lib/api')>();
  return {
    ...actual,
    discountsApi: {
      ...actual.discountsApi,
      list: () => listMock(),
      create: vi.fn(), update: vi.fn(), delete: vi.fn(), reorder: vi.fn(),
    },
    productsApi: { ...actual.productsApi, list: () => Promise.resolve([]) },
  };
});

import { Marketing } from './Marketing';
import { ConfirmProvider } from '../ConfirmDialog';
import { formatMoney } from '../../lib/currency';
import type { DiscountResponse } from '../../lib/api';

const base: DiscountResponse = {
  id: 1, code: 'CODE', name: null, type: 'PERCENTAGE', value: 10, usageLimit: null,
  minSpend: null, usedCount: 0, startsAt: null, endsAt: null, active: true, firstOrderOnly: false,
  canStackWithSale: false, isPublic: false, appliesToDelivery: false, productIds: [],
} as unknown as DiscountResponse;

/** Render one discount and return its table row (scoped so the stat cards above never match). */
async function renderRow(d: DiscountResponse): Promise<HTMLElement> {
  listMock.mockReset().mockResolvedValue([d]);
  render(<ConfirmProvider><Marketing storeId={1} currency="SGD" /></ConfirmProvider>);
  const edit = await screen.findByLabelText(`Edit ${d.code}`);
  return edit.closest('tr') as HTMLElement;
}

beforeEach(() => { cleanup(); });

describe('Marketing list rows', () => {
  it('free delivery row: code once, what it does with the minimum, a globe for public, no tag', async () => {
    const row = await renderRow({ ...base, code: 'FREESHIP', type: 'FREE_DELIVERY', value: 0, usedCount: 4, minSpend: 100, isPublic: true });
    const r = within(row);

    // The code appears exactly once in the row (line 1 only, never repeated on line 2).
    expect(r.getAllByText('FREESHIP')).toHaveLength(1);
    expect(r.getByText(`Free delivery · min ${formatMoney(100, 'SGD')}`)).toBeTruthy();
    expect(r.getByText('Used 4')).toBeTruthy();
    // Public shows a globe icon, never the word "Public"; active shows no tag.
    expect(r.getByRole('img', { name: 'Shown in shop offers' })).toBeTruthy();
    expect(r.queryByText('Public')).toBeNull();
    expect(r.queryByText('Active')).toBeNull();
    ['Draft', 'Off', 'Expired', 'Scheduled'].forEach((t) => expect(r.queryByText(t)).toBeNull());
  });

  it('percent row with a limit and dates: effect, scope, min, "Used 3 of 50", date range, no globe when private', async () => {
    const row = await renderRow({
      ...base, code: 'SAVE10', type: 'PERCENTAGE', value: 10, usageLimit: 50, usedCount: 3,
      minSpend: 20, startsAt: '2020-01-01T00:00:00', endsAt: '2099-12-31T23:59:59', isPublic: false,
    });
    const r = within(row);

    expect(r.getByText(`10% off · whole order · min ${formatMoney(20, 'SGD')}`)).toBeTruthy();
    expect(r.getByText('Used 3 of 50')).toBeTruthy();
    // Date line uses the same day+short-month formatting the row does, in the run locale.
    const short = (iso: string) => new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
    expect(r.getByText(`${short('2020-01-01T00:00:00')} to ${short('2099-12-31T23:59:59')}`)).toBeTruthy();
    // Private: no globe. Active and in range: no tag.
    expect(r.queryByRole('img', { name: 'Shown in shop offers' })).toBeNull();
    ['Draft', 'Off', 'Expired', 'Scheduled', 'Active'].forEach((t) => expect(r.queryByText(t)).toBeNull());
    // No "unlimited" or "no date limit" wording.
    expect(r.queryByText(/unlimited/i)).toBeNull();
    expect(r.queryByText(/no date limit/i)).toBeNull();
  });

  it('a switched-off private discount shows a single Draft tag and no globe', async () => {
    const row = await renderRow({ ...base, code: 'HALFOFF', active: false, isPublic: false });
    const r = within(row);
    expect(r.getByText('Draft')).toBeTruthy();
    ['Off', 'Expired', 'Scheduled', 'Active', 'Public'].forEach((t) => expect(r.queryByText(t)).toBeNull());
    expect(r.queryByRole('img', { name: 'Shown in shop offers' })).toBeNull();
  });

  it('a switched-off public discount shows an Off tag and no globe (globe is for public AND active)', async () => {
    const row = await renderRow({ ...base, code: 'WAS5', active: false, isPublic: true });
    const r = within(row);
    expect(r.getByText('Off')).toBeTruthy();
    // The globe only shows for a code that is both public and active, so a switched-off one hides it.
    expect(r.queryByRole('img', { name: 'Shown in shop offers' })).toBeNull();
    ['Draft', 'Expired', 'Scheduled', 'Active', 'Public'].forEach((t) => expect(r.queryByText(t)).toBeNull());
  });

  it('an ended discount shows a single Expired tag', async () => {
    const row = await renderRow({ ...base, code: 'OLD', active: true, endsAt: '2020-01-01T00:00:00' });
    const r = within(row);
    expect(r.getByText('Expired')).toBeTruthy();
    ['Draft', 'Off', 'Scheduled', 'Active'].forEach((t) => expect(r.queryByText(t)).toBeNull());
  });
});
