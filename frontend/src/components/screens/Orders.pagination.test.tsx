// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, cleanup, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, useSearchParams } from 'react-router-dom';

const listMock = vi.fn();
vi.mock('../../lib/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../lib/api')>();
  return { ...actual, ordersApi: { ...actual.ordersApi, list: () => listMock() } };
});

import { Orders } from './Orders';
import type { OrderResponse } from '../../lib/api';
import type { Store } from '../../App';

const base = {
  customerId: null, customerName: null, merchantId: 1, merchantName: 'Kiri Brew',
  paymentMethod: null, paymentReference: null, contactEmail: null, deliveryAddress: null, notes: null,
  createdAt: '2026-11-08T00:00:00Z', subtotal: 10, deliveryFee: 0, deliveryFeePending: false,
  discountAmount: 0, deliveryDiscount: 0, discountCode: null, orderGroupId: null, totalAmount: 10,
  customerTags: [], items: [],
};
// 25 orders, all PAID/PICKUP/APP so the only filter we apply (status) is easy to reason about.
// One is CONFIRMED, the rest PENDING, so filtering to Confirmed leaves a single result.
const pad = (n: number) => `C${String(n).padStart(2, '0')}`;
const ORDERS = Array.from({ length: 25 }, (_, i) => ({
  ...base, id: i + 1, contactName: pad(i + 1), contactPhone: `9${i}`,
  status: i === 24 ? 'CONFIRMED' : 'PENDING', paymentStatus: 'PAID', orderType: 'PICKUP',
  source: 'MANUAL', whatsappRef: null,
})) as unknown as OrderResponse[];

const STORE = { id: '1', name: 'Kiri Brew', slug: 'kiri', color: '#000', currency: 'SGD' } as Store;

function Probe() {
  const [sp] = useSearchParams();
  return <div data-testid="opage">{sp.get('opage') ?? ''}</div>;
}
const renderOrders = () => render(
  <MemoryRouter><Orders store={STORE} onNavigate={() => {}} /><Probe /></MemoryRouter>,
);

beforeEach(() => {
  cleanup();
  listMock.mockReset().mockResolvedValue(ORDERS);
  window.matchMedia = ((q: string) => ({
    matches: false, media: q, onchange: null,
    addEventListener: () => {}, removeEventListener: () => {},
    addListener: () => {}, removeListener: () => {}, dispatchEvent: () => false,
  } as unknown as MediaQueryList));
});

/** The value shown in the "Total Orders" stat card (scoped so the footer total never matches). */
const statOrders = () => {
  const label = screen.getByText('Total Orders');
  return within(label.parentElement as HTMLElement).getByText(/^\d+$/).textContent;
};

describe('Orders: pagination', () => {
  it('shows 20 to a page, advances with Next, and leaves the stat cards and total unchanged', async () => {
    const user = userEvent.setup();
    renderOrders();
    await screen.findByText('C01');

    // Page 1: first twenty only.
    expect(screen.getByText('C20')).toBeTruthy();
    expect(screen.queryByText('C21')).toBeNull();
    expect(screen.getByText('Page 1 of 2')).toBeTruthy();
    expect(screen.getByText('Total 25 orders')).toBeTruthy();
    expect(statOrders()).toBe('25');

    // Next: the last five, and the first page's rows are gone.
    await user.click(screen.getByRole('button', { name: 'Next' }));
    expect(screen.getByText('C21')).toBeTruthy();
    expect(screen.getByText('C25')).toBeTruthy();
    expect(screen.queryByText('C01')).toBeNull();
    expect(screen.getByText('Page 2 of 2')).toBeTruthy();
    expect(screen.getByTestId('opage').textContent).toBe('2');

    // The stat card and the total line never move when paging.
    expect(statOrders()).toBe('25');
    expect(screen.getByText('Total 25 orders')).toBeTruthy();
  });

  it('resets to page 1 when a filter changes', async () => {
    const user = userEvent.setup();
    renderOrders();
    await screen.findByText('C01');

    await user.click(screen.getByRole('button', { name: 'Next' }));
    expect(screen.getByTestId('opage').textContent).toBe('2');

    // Apply a status filter: the page falls back to 1 (opage cleared) and the one
    // confirmed order shows on its own.
    await user.click(screen.getByRole('button', { name: /Filters/ }));
    const panel = screen.getByRole('dialog', { name: 'Filters' });
    await user.click(within(panel).getByRole('button', { name: /Confirmed/ }));
    await user.click(within(panel).getByRole('button', { name: /Show 1 order/ }));

    expect(screen.getByTestId('opage').textContent).toBe('');
    expect(screen.getByText('C25')).toBeTruthy();
    expect(screen.getByText('Total 1 order')).toBeTruthy();
  });
});
