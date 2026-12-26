// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, cleanup, within, waitFor } from '@testing-library/react';

const ownerList = vi.fn();
vi.mock('../../lib/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../lib/api')>();
  return { ...actual, ordersApi: { ...actual.ordersApi, list: (storeId: number) => ownerList(storeId) } };
});

import { Dashboard } from './Dashboard';

const STORE = { id: '7', name: 'Kiri Brew', slug: 'kiri', color: '#000000', currency: 'SGD' } as never;

// Recent dates so the orders fall inside the Dashboard's default range.
const daysAgo = (n: number): string => {
  const d = new Date();
  d.setDate(d.getDate() - n);
  return d.toISOString();
};
const order = (id: number, status: string) => ({
  id, status, createdAt: daysAgo(1), totalAmount: 10, customerName: null,
  orderType: 'PICKUP', paymentStatus: 'PAID', items: [],
});

beforeEach(() => {
  cleanup();
  ownerList.mockReset();
});

describe('Dashboard Orders tile: not cancelled / cancelled note', () => {
  it('splits the total and the two add up to the value', async () => {
    ownerList.mockResolvedValue([order(1, 'COMPLETED'), order(2, 'READY'), order(3, 'CANCELLED')]);
    render(<Dashboard store={STORE} onNavigate={vi.fn()} />);
    const card = await waitFor(() => (screen.getByText('Orders').parentElement as HTMLElement));
    expect(within(card).getByText('3')).toBeTruthy();
    expect(within(card).getByText('2 not cancelled, 1 cancelled')).toBeTruthy();
  });
});
