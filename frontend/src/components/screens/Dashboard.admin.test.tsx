// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, cleanup, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

const ownerList = vi.fn();
const adminList = vi.fn();
const ordersFor = vi.fn((id: number) => ({ list: () => adminList(id) }));

vi.mock('../../lib/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../lib/api')>();
  return {
    ...actual,
    ordersApi: { ...actual.ordersApi, list: (storeId: number) => ownerList(storeId) },
    adminApi: { ...actual.adminApi, ordersFor: (id: number) => ordersFor(id) },
  };
});

import { Dashboard } from './Dashboard';

const STORE = { id: '7', name: 'Kiri Brew', slug: 'kiri', color: '#000000', currency: 'SGD' } as never;
const ORDER = {
  id: 101, status: 'COMPLETED', createdAt: '2026-07-07T09:00:00', totalAmount: 20,
  customerName: 'Mei', items: [], orderType: 'DELIVERY', paymentStatus: 'PAID',
};

beforeEach(() => {
  cleanup();
  ownerList.mockReset().mockResolvedValue([]);
  adminList.mockReset().mockResolvedValue([ORDER]);
  ordersFor.mockClear();
});

describe('Dashboard admin data source', () => {
  it('reads orders through the admin endpoint when adminMerchantId is set', async () => {
    render(<Dashboard store={STORE} onNavigate={vi.fn()} adminMerchantId={7} />);

    await waitFor(() => expect(ordersFor).toHaveBeenCalledWith(7));
    expect(adminList).toHaveBeenCalledWith(7);
    expect(ownerList).not.toHaveBeenCalled();
    expect(await screen.findByText(/#101/)).toBeTruthy(); // recent order from the admin feed
  });

  it('reads orders through the owner endpoint when it is not an admin view', async () => {
    render(<Dashboard store={STORE} onNavigate={vi.fn()} />);

    await waitFor(() => expect(ownerList).toHaveBeenCalledWith(7));
    expect(ordersFor).not.toHaveBeenCalled();
  });

  it('filters the tiles with the shared date range control', async () => {
    render(<Dashboard store={STORE} onNavigate={vi.fn()} />);

    await waitFor(() => expect(ownerList).toHaveBeenCalledWith(7));
    expect(screen.getByRole('button', { name: 'Date range' })).toBeTruthy();
  });
});

describe('Dashboard Top products range', () => {
  // Dates relative to the real "today" so the shared control (which resolves against
  // the current day) and the browser filter agree without mocking the clock.
  const daysAgo = (n: number): string => {
    const d = new Date();
    d.setDate(d.getDate() - n);
    return d.toISOString();
  };
  const sale = (name: string, qty: number, when: string) => ({
    id: Math.floor(Math.random() * 1e6), status: 'COMPLETED', createdAt: when, totalAmount: 10,
    customerName: null, orderType: 'PICKUP', paymentStatus: 'PAID',
    items: [{ productName: name, quantity: qty }],
  });

  it('uses the shared control, defaults to All time, and narrows to a picked range', async () => {
    const user = userEvent.setup();
    ownerList.mockResolvedValue([sale('Old Bean', 3, daysAgo(60)), sale('Fresh Bean', 1, daysAgo(0))]);
    render(<Dashboard store={STORE} onNavigate={vi.fn()} />);
    await waitFor(() => expect(ownerList).toHaveBeenCalledWith(7));

    // The card uses the shared date range control, defaulting to All time.
    const control = await screen.findByRole('button', { name: 'Top products period' });
    expect(control.textContent).toContain('All time');
    // All time counts both the 60-day-old and today's fulfilled sales.
    expect(await screen.findByText('Old Bean')).toBeTruthy();
    expect(screen.getByText('Fresh Bean')).toBeTruthy();

    // Narrowing to Today drops the old sale, in the browser.
    await user.click(control);
    await user.click(screen.getByRole('menuitemradio', { name: 'Today' }));
    await waitFor(() => expect(screen.queryByText('Old Bean')).toBeNull());
    expect(screen.getByText('Fresh Bean')).toBeTruthy();
  });

  it('shows a period-appropriate empty state when a range has no sales', async () => {
    const user = userEvent.setup();
    ownerList.mockResolvedValue([sale('Old Bean', 3, daysAgo(60))]);
    render(<Dashboard store={STORE} onNavigate={vi.fn()} />);
    await waitFor(() => expect(ownerList).toHaveBeenCalledWith(7));

    const control = await screen.findByRole('button', { name: 'Top products period' });
    await user.click(control);
    await user.click(screen.getByRole('menuitemradio', { name: 'Today' }));
    expect(await screen.findByText('No completed sales in this period.')).toBeTruthy();
  });
});
