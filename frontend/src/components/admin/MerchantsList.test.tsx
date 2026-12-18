// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, cleanup, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { mockMatchMedia } from '../../test-utils/matchMedia';

const searchMerchants = vi.fn();

vi.mock('../../lib/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../lib/api')>();
  return {
    ...actual,
    adminApi: { ...actual.adminApi, searchMerchants: (params?: unknown) => searchMerchants(params), businessTypes: () => Promise.resolve([]) },
  };
});

import { MerchantsList } from './MerchantsList';
import { formatMoney } from '../../lib/currency';

function row(id: number) {
  return {
    id, name: `Store ${id}`, slug: `store-${id}`, ownerName: 'Owner', ownerEmail: `owner${id}@x.com`,
    status: 'ACTIVE' as const, currency: 'SGD', createdAt: '2026-07-07T09:00:00',
    productCount: 0, orderCount: 0, customerCount: 0, ordersLast30Days: 0,
    lastOrderAt: null, archivedAt: null, protectedFromDeletion: false, sales: 0,
  };
}

// 25 stores total: page 1 has 20, page 2 has 5.
function pageFor(page: number) {
  const all = Array.from({ length: 25 }, (_, i) => row(i + 1));
  const content = all.slice((page - 1) * 20, page * 20);
  return { content, totalElements: 25, totalPages: 2, page };
}

function renderList() {
  return render(
    <MerchantsList onView={vi.fn()} onToggleSuspend={vi.fn()} busyId={null} reloadToken={0} />,
  );
}

beforeEach(() => {
  cleanup();
  mockMatchMedia(false);
  searchMerchants.mockReset().mockImplementation((p: { page?: number }) => Promise.resolve(pageFor(p?.page ?? 1)));
});

describe('MerchantsList', () => {
  it('pages through server results with the total count', async () => {
    const user = userEvent.setup();
    renderList();

    expect(await screen.findByText('Showing 1 to 20 of 25')).toBeTruthy();
    expect(screen.getByText('Page 1 of 2')).toBeTruthy();
    expect(screen.getByText('Store 1')).toBeTruthy();
    expect(screen.queryByText('Store 25')).toBeNull();

    await user.click(screen.getByRole('button', { name: 'Next' }));

    expect(await screen.findByText('Showing 21 to 25 of 25')).toBeTruthy();
    expect(screen.getByText('Page 2 of 2')).toBeTruthy();
    expect(screen.getByText('Store 25')).toBeTruthy();
    await waitFor(() => expect(searchMerchants).toHaveBeenCalledWith(expect.objectContaining({ page: 2 })));
  });

  it('shows the empty message when nothing matches', async () => {
    searchMerchants.mockResolvedValue({ content: [], totalElements: 0, totalPages: 1, page: 1 });
    renderList();
    expect(await screen.findByText('No stores match your search')).toBeTruthy();
  });

  it('searches the server as the box is typed, from the first page', async () => {
    const user = userEvent.setup();
    renderList();
    await screen.findByText('Showing 1 to 20 of 25');

    await user.type(screen.getByLabelText('Search merchants'), 'kiri');
    await waitFor(() =>
      expect(searchMerchants).toHaveBeenCalledWith(expect.objectContaining({ q: 'kiri', page: 1 })));
  });

  it('labels an archived store "Deleted by owner", not "Archived"', async () => {
    searchMerchants.mockResolvedValue({
      content: [{ ...row(1), status: 'ARCHIVED' as const }], totalElements: 1, totalPages: 1, page: 1,
    });
    renderList();
    expect(await screen.findByText('Deleted by owner')).toBeTruthy();
    expect(screen.queryByText('Archived')).toBeNull();
  });

  it('right-aligns the numeric count columns and their headings so numbers line up', async () => {
    searchMerchants.mockResolvedValue({
      content: [{ ...row(1), productCount: 3, orderCount: 42, customerCount: 7 }],
      totalElements: 1, totalPages: 1, page: 1,
    });
    renderList();
    await screen.findByText('Store 1');

    // Each numeric heading is right-aligned.
    for (const name of ['Products', 'Orders', 'Customers']) {
      const th = screen.getByRole('columnheader', { name });
      expect(th.style.textAlign).toBe('right');
    }
    // And each numeric cell matches its heading's alignment.
    for (const value of ['3', '42', '7']) {
      const td = screen.getByRole('cell', { name: value });
      expect(td.style.textAlign).toBe('right');
    }
    // A text column (the store name) stays left-aligned.
    expect(screen.getByRole('columnheader', { name: 'Store' }).style.textAlign).toBe('left');
  });

  it('shows a Sales column in the store currency', async () => {
    searchMerchants.mockResolvedValue({
      content: [{ ...row(1), sales: 1234.5, currency: 'SGD' }], totalElements: 1, totalPages: 1, page: 1,
    });
    renderList();
    await screen.findByText('Store 1');
    const header = screen.getByRole('columnheader', { name: 'Sales' });
    expect(header.style.textAlign).toBe('right');
    expect(screen.getByRole('cell', { name: formatMoney(1234.5, 'SGD') })).toBeTruthy();
  });

  it('offers Top sales only once a currency is picked, then sorts by sales', async () => {
    const user = userEvent.setup();
    renderList();
    await screen.findByText('Showing 1 to 20 of 25');

    // With no currency, the Top sales option is present but disabled with a hint.
    await user.click(screen.getByLabelText('Sort by'));
    const hint = await screen.findByRole('option', { name: 'Top sales (pick a currency first)' });
    expect(hint.getAttribute('aria-disabled')).toBe('true');
    await user.keyboard('{Escape}');

    // Pick a currency, then Top sales is selectable and sorts by sales.
    await user.click(screen.getByLabelText('Filter by currency'));
    await user.click(await screen.findByRole('option', { name: 'SGD' }));
    await user.click(screen.getByLabelText('Sort by'));
    await user.click(await screen.findByRole('option', { name: 'Top sales' }));
    await waitFor(() => expect(searchMerchants).toHaveBeenCalledWith(
      expect.objectContaining({ sort: 'sales', currency: 'SGD' })));
  });

  it('falls back to Newest when the currency is cleared while Top sales is selected', async () => {
    const user = userEvent.setup();
    renderList();
    await screen.findByText('Showing 1 to 20 of 25');

    await user.click(screen.getByLabelText('Filter by currency'));
    await user.click(await screen.findByRole('option', { name: 'SGD' }));
    await user.click(screen.getByLabelText('Sort by'));
    await user.click(await screen.findByRole('option', { name: 'Top sales' }));
    await waitFor(() => expect(searchMerchants).toHaveBeenCalledWith(expect.objectContaining({ sort: 'sales' })));

    // Clearing the currency drops Top sales back to Newest.
    await user.click(screen.getByLabelText('Filter by currency'));
    await user.click(await screen.findByRole('option', { name: 'All currencies' }));
    await waitFor(() => expect(searchMerchants).toHaveBeenCalledWith(
      expect.objectContaining({ sort: 'newest', currency: '' })));
  });

  it('on mobile, hides filters behind a Filters button and lists stores as cards', async () => {
    mockMatchMedia(true);
    const user = userEvent.setup();
    renderList();
    await screen.findByText('Showing 1 to 20 of 25');

    // Filter dropdowns are collapsed until the Filters button is tapped.
    expect(screen.queryByLabelText('Filter by status')).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Filters' }));
    expect(await screen.findByLabelText('Filter by status')).toBeTruthy();

    // Stores render as cards with per-store View / Suspend actions (no data table).
    expect(screen.getByRole('button', { name: 'View Store 1' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Suspend Store 1' })).toBeTruthy();
    expect(document.querySelector('table')).toBeNull();
  });

  it('shows nothing then the table skeleton while first loading, never the loading text', async () => {
    searchMerchants.mockReset().mockReturnValue(new Promise(() => {})); // never resolves
    const { container } = renderList();
    expect(container.querySelector('.mo-skeleton')).toBeNull();
    await waitFor(() => expect(container.querySelector('.mo-skeleton')).toBeTruthy());
    expect(screen.queryByText('Loading…')).toBeNull();
  });
});
