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
  it('free delivery row, public and active: code once, minimum, an Active tag, no globe, no Code only', async () => {
    const row = await renderRow({ ...base, code: 'FREESHIP', type: 'FREE_DELIVERY', value: 0, usedCount: 4, minSpend: 100, isPublic: true });
    const r = within(row);

    // The code appears exactly once in the row (line 1 only, never repeated on line 2).
    expect(r.getAllByText('FREESHIP')).toHaveLength(1);
    expect(r.getByText(`Free delivery · min ${formatMoney(100, 'SGD')}`)).toBeTruthy();
    expect(r.getByText('Used 4')).toBeTruthy();
    // Active and shown in shop offers: the Active tag, never a globe or the word Public, and no
    // "Code only" because the code is public. (The row's on/off switch also reads "Active"; the
    // status word is asserted on the tag element itself.)
    expect(r.getByText('Active', { selector: '.text-tag' })).toBeTruthy();
    expect(r.queryByRole('img', { name: 'Shown in shop offers' })).toBeNull();
    expect(r.queryByText('Public')).toBeNull();
    expect(r.queryByText(/Code only/)).toBeNull();
    ['Draft', 'Off', 'Expired', 'Scheduled'].forEach((t) => expect(r.queryByText(t)).toBeNull());
  });

  it('percent row, private and active: effect, scope, min, "Code only", "Used 3 of 50", date range, no globe', async () => {
    const row = await renderRow({
      ...base, code: 'SAVE10', type: 'PERCENTAGE', value: 10, usageLimit: 50, usedCount: 3,
      minSpend: 20, startsAt: '2020-01-01T00:00:00', endsAt: '2099-12-31T23:59:59', isPublic: false,
    });
    const r = within(row);

    // Active and not public: line 2 ends with "Code only".
    expect(r.getByText(`10% off · whole order · min ${formatMoney(20, 'SGD')} · Code only`)).toBeTruthy();
    expect(r.getByText('Used 3 of 50')).toBeTruthy();
    // Date line uses the same day+short-month formatting the row does, in the run locale.
    const short = (iso: string) => new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
    expect(r.getByText(`${short('2020-01-01T00:00:00')} to ${short('2099-12-31T23:59:59')}`)).toBeTruthy();
    // Active and in range: the Active tag, and never a globe.
    expect(r.getByText('Active', { selector: '.text-tag' })).toBeTruthy();
    expect(r.queryByRole('img', { name: 'Shown in shop offers' })).toBeNull();
    ['Draft', 'Off', 'Expired', 'Scheduled'].forEach((t) => expect(r.queryByText(t)).toBeNull());
    // No "unlimited" or "no date limit" wording.
    expect(r.queryByText(/unlimited/i)).toBeNull();
    expect(r.queryByText(/no date limit/i)).toBeNull();
  });

  it('a switched-off private discount shows a single Off tag (never Draft), no globe, no Code only', async () => {
    const row = await renderRow({ ...base, code: 'HALFOFF', active: false, isPublic: false });
    const r = within(row);
    expect(r.getByText('Off', { selector: '.text-tag' })).toBeTruthy();
    // Code only is only for a running (active) code, so an off code never shows it.
    expect(r.queryByText(/Code only/)).toBeNull();
    ['Draft', 'Expired', 'Scheduled', 'Active', 'Public'].forEach((t) => expect(r.queryByText(t)).toBeNull());
    expect(r.queryByRole('img', { name: 'Shown in shop offers' })).toBeNull();
  });

  it('a switched-off public discount shows an Off tag and no globe', async () => {
    const row = await renderRow({ ...base, code: 'WAS5', active: false, isPublic: true });
    const r = within(row);
    expect(r.getByText('Off', { selector: '.text-tag' })).toBeTruthy();
    expect(r.queryByRole('img', { name: 'Shown in shop offers' })).toBeNull();
    ['Draft', 'Expired', 'Scheduled', 'Active', 'Public'].forEach((t) => expect(r.queryByText(t)).toBeNull());
  });

  it('an ended discount shows a single Expired tag, no globe', async () => {
    const row = await renderRow({ ...base, code: 'OLD', active: true, endsAt: '2020-01-01T00:00:00' });
    const r = within(row);
    expect(r.getByText('Expired')).toBeTruthy();
    expect(r.queryByRole('img', { name: 'Shown in shop offers' })).toBeNull();
    // The code is active (just expired), so its on/off switch reads "Active"; the tag does not.
    expect(r.queryByText('Active', { selector: '.text-tag' })).toBeNull();
    ['Draft', 'Off', 'Scheduled'].forEach((t) => expect(r.queryByText(t)).toBeNull());
  });
});
