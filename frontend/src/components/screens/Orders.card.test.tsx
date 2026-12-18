// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, cleanup, within, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { mockMatchMedia } from '../../test-utils/matchMedia';

const listMock = vi.fn();
const adminListMock = vi.fn();
vi.mock('../../lib/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../lib/api')>();
  return {
    ...actual,
    ordersApi: { ...actual.ordersApi, list: () => listMock() },
    adminApi: {
      ...actual.adminApi,
      ordersFor: () => ({ list: () => adminListMock(), updateStatus: vi.fn(), updatePaymentStatus: vi.fn() }),
    },
  };
});

import { Orders } from './Orders';
import type { OrderResponse } from '../../lib/api';
import type { Store } from '../../App';

const base = {
  customerId: null, customerName: null, merchantId: 1, merchantName: 'Kiri Brew',
  paymentReference: null, contactEmail: null, deliveryAddress: null, notes: null,
  createdAt: '2026-11-08T09:00:00Z', subtotal: 10, deliveryFee: 0, deliveryFeePending: false,
  discountAmount: 0, deliveryDiscount: 0, discountCode: null, orderGroupId: null, totalAmount: 10,
  whatsappRef: null,
};
// Storefront + pending => a New order; three items; a customer tag; a payment method.
const NEW_ORDER = {
  ...base, id: 101, contactName: 'Ann', contactPhone: '91', status: 'PENDING', paymentStatus: 'UNPAID',
  orderType: 'PICKUP', source: 'STOREFRONT', paymentMethod: 'PayNow',
  customerTags: [{ name: 'VIP' }],
  items: [{ quantity: 3, productName: 'Latte', lineSubtotal: 18, modifiers: [], notes: null }],
} as unknown as OrderResponse;
// Manual + completed => no New tag; one item; no customer tags; no payment method.
const PLAIN_ORDER = {
  ...base, id: 102, contactName: 'Bob', contactPhone: '92', status: 'COMPLETED', paymentStatus: 'PAID',
  orderType: 'DELIVERY', source: 'MANUAL', paymentMethod: null,
  customerTags: [],
  items: [{ quantity: 1, productName: 'Tea', lineSubtotal: 5, modifiers: [], notes: null }],
} as unknown as OrderResponse;

const STORE = { id: '1', name: 'Kiri Brew', slug: 'kiri', color: '#000', currency: 'SGD' } as Store;

const renderMerchant = () => render(<MemoryRouter><Orders store={STORE} onNavigate={() => {}} /></MemoryRouter>);

/** The phone order card for one order, scoped so the stat cards above never match.
 *  Waits until the list has settled into its phone cards. */
async function cardFor(name: string): Promise<HTMLElement> {
  return await waitFor(() => {
    const row = screen.getByText(name).closest('.mo-table-card-row');
    if (!row) throw new Error('phone card not ready');
    return row as HTMLElement;
  });
}

beforeEach(() => {
  cleanup();
  listMock.mockReset().mockResolvedValue([NEW_ORDER, PLAIN_ORDER]);
  adminListMock.mockReset().mockResolvedValue([NEW_ORDER]);
  mockMatchMedia(true); // phone: the list renders as cards
});

describe('Orders phone card', () => {
  it('a New storefront order shows the four rows: number with New tag and total, customer with tags, the grey line with many items, and the badges with the method', async () => {
    renderMerchant();
    const card = within(await cardFor('Ann'));

    // Row 1: order number, New tag, total.
    expect(card.getByText('#101')).toBeTruthy();
    expect(card.getByText('New')).toBeTruthy();
    expect(card.getByText('S$10.00')).toBeTruthy();
    // Row 2: customer name and its tag chip.
    expect(card.getByText('Ann')).toBeTruthy();
    expect(card.getByText('VIP')).toBeTruthy();
    // Row 3: one grey line, fulfilment word (plain, no pill), item count, date, joined by dots.
    expect(card.getByText(/^Pickup · 3 items · /)).toBeTruthy();
    // Row 4: status badge, payment badge, and the method as small grey text.
    expect(card.getByText('Pending')).toBeTruthy();
    expect(card.getByText('UNPAID')).toBeTruthy();
    expect(card.getByText('PayNow')).toBeTruthy();
  });

  it('a plain order has no New tag, reads "1 item", and hides the method when there is none', async () => {
    renderMerchant();
    const card = within(await cardFor('Bob'));

    expect(card.queryByText('New')).toBeNull();
    expect(card.getByText(/^Delivery · 1 item · /)).toBeTruthy();
    expect(card.getByText('Completed')).toBeTruthy();
    expect(card.getByText('PAID')).toBeTruthy();
    // No payment method on this order, so no method text sits beside the badges.
    expect(card.queryByText('PayNow')).toBeNull();
    expect(card.queryByText('Cash')).toBeNull();
  });

  it('tapping the card still opens the order detail', async () => {
    const user = userEvent.setup();
    renderMerchant();
    const card = await cardFor('Ann');
    expect(screen.queryByText('ITEMS')).toBeNull();
    await user.click(within(card).getByText('Ann'));
    expect(await screen.findByText('ITEMS')).toBeTruthy();
  });

  it('the admin read-only view uses the same card and opens the detail on tap, with no change buttons', async () => {
    const user = userEvent.setup();
    render(<MemoryRouter><Orders store={STORE} onNavigate={() => {}} adminMerchantId={1} readOnly /></MemoryRouter>);
    const card = within(await cardFor('Ann'));
    expect(card.getByText('#101')).toBeTruthy();
    expect(card.getByText(/^Pickup · 3 items · /)).toBeTruthy();

    await user.click(screen.getByText('Ann'));
    expect(await screen.findByText('ITEMS')).toBeTruthy();
    // Read-only: no status or payment change buttons in the detail.
    expect(screen.queryByRole('button', { name: 'PAID' })).toBeNull();
    expect(screen.queryByRole('button', { name: /Cancel Order|^Mark /i })).toBeNull();
  });

  it('while orders load on a phone it shows card-shaped skeletons, not the loading line', async () => {
    listMock.mockReset().mockReturnValue(new Promise<OrderResponse[]>(() => {})); // never resolves: stays loading
    renderMerchant();
    // The skeleton appears after the 300ms delay inside the busy table card.
    const region = await waitFor(() => {
      const el = document.querySelector('[aria-busy="true"]');
      if (!el || !el.querySelector('.mo-skeleton')) throw new Error('skeleton not ready');
      return el as HTMLElement;
    });
    // Five placeholder cards, each a real card shell with skeleton blocks inside.
    expect(region.querySelectorAll('.mo-table-card-row')).toHaveLength(5);
    expect(region.querySelectorAll('.mo-skeleton').length).toBeGreaterThan(0);
    // The plain "Loading orders…" text line is not used anywhere.
    expect(screen.queryByText('Loading orders…')).toBeNull();
  });
});
