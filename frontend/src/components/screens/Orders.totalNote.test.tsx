// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, cleanup, within, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { mockMatchMedia } from '../../test-utils/matchMedia';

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
const mk = (id: number, status: string) =>
  ({ ...base, id, contactName: 'C' + id, contactPhone: '9' + id, status, paymentStatus: 'PAID', orderType: 'PICKUP', source: 'MANUAL', whatsappRef: null } as unknown as OrderResponse);

const STORE = { id: '1', name: 'Kiri Brew', slug: 'kiri', color: '#000', currency: 'SGD' } as Store;

const renderOrders = () => render(<MemoryRouter><Orders store={STORE} onNavigate={() => {}} /></MemoryRouter>);

/** The "Total Orders" card value and its note, read from the card the label sits in. */
async function totalCard(): Promise<HTMLElement> {
  return await waitFor(() => {
    const label = screen.getByText('Total Orders');
    return label.parentElement as HTMLElement;
  });
}

beforeEach(() => {
  cleanup();
  mockMatchMedia(false);
});

describe('Total Orders card: not cancelled / cancelled note', () => {
  it('splits the total into not cancelled and cancelled, and the two add up to the value', async () => {
    // 3 not cancelled (PENDING, CONFIRMED, COMPLETED) + 2 cancelled = 5 total.
    listMock.mockResolvedValue([
      mk(1, 'PENDING'), mk(2, 'CONFIRMED'), mk(3, 'COMPLETED'), mk(4, 'CANCELLED'), mk(5, 'CANCELLED'),
    ]);
    renderOrders();
    const card = await totalCard();
    expect(within(card).getByText('5')).toBeTruthy();          // the value is unchanged
    expect(within(card).getByText('3 not cancelled, 2 cancelled')).toBeTruthy();
  });

  it('shows 0 cancelled when none is cancelled', async () => {
    listMock.mockResolvedValue([mk(1, 'PENDING'), mk(2, 'READY'), mk(3, 'COMPLETED')]);
    renderOrders();
    const card = await totalCard();
    expect(within(card).getByText('3')).toBeTruthy();
    expect(within(card).getByText('3 not cancelled, 0 cancelled')).toBeTruthy();
  });
});
