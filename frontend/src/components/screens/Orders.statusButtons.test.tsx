// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, cleanup, within, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { mockMatchMedia } from '../../test-utils/matchMedia';

const listMock = vi.fn();
const updateStatusMock = vi.fn();

vi.mock('../../lib/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../lib/api')>();
  return {
    ...actual,
    ordersApi: {
      ...actual.ordersApi,
      list: () => listMock(),
      updateStatus: (storeId: number, orderId: number, status: string, opts?: any) =>
        updateStatusMock(storeId, orderId, status, opts),
    },
  };
});

import { Orders } from './Orders';
import { ConfirmProvider } from '../ConfirmDialog';
import type { OrderResponse } from '../../lib/api';
import type { Store } from '../../App';

const base = {
  customerId: null, customerName: null, merchantId: 1, merchantName: 'Kiri Brew',
  paymentReference: null, contactEmail: null, deliveryAddress: null, notes: null,
  createdAt: '2026-11-08T09:00:00Z', subtotal: 10, deliveryFee: 0, deliveryFeePending: false,
  discountAmount: 0, deliveryDiscount: 0, discountCode: null, orderGroupId: null, totalAmount: 10,
  whatsappRef: null, orderType: 'PICKUP', source: 'STOREFRONT', paymentMethod: null, customerTags: [],
  items: [{ quantity: 1, productName: 'Latte', lineSubtotal: 10, modifiers: [], notes: null }],
};
const mk = (id: number, status: string, orderType: 'PICKUP' | 'DELIVERY') =>
  ({ ...base, id, contactName: 'Cust ' + id, contactPhone: '91', status, paymentStatus: 'PAID', orderType } as unknown as OrderResponse);

const STORE = { id: '1', name: 'Kiri Brew', slug: 'kiri', color: '#000', currency: 'SGD' } as Store;

const renderMerchant = () =>
  render(
    <ConfirmProvider>
      <MemoryRouter><Orders store={STORE} onNavigate={() => {}} /></MemoryRouter>
    </ConfirmProvider>,
  );

async function expand(id: number): Promise<HTMLElement> {
  const row = await waitFor(() => {
    const r = screen.getByText('Cust ' + id).closest('tr');
    if (!r) throw new Error('row not ready');
    return r as HTMLElement;
  });
  await userEvent.click(row);
  return await waitFor(() => {
    const panel = document.querySelector('.orders-detail') as HTMLElement | null;
    if (!panel) throw new Error('detail not open');
    return panel;
  });
}

const btn = (panel: HTMLElement, name: string) => within(panel).queryByRole('button', { name });

beforeEach(() => {
  cleanup();
  updateStatusMock.mockReset().mockImplementation((_s, id, status) => Promise.resolve(mk(id, status, 'PICKUP')));
  mockMatchMedia(false); // desktop: rows expand to show the status controls
});

describe('next status buttons by fulfilment type', () => {
  it('a pickup READY order offers Completed and Cancel only, never a delivery step', async () => {
    listMock.mockResolvedValue([mk(301, 'READY', 'PICKUP')]);
    renderMerchant();
    const p = await expand(301);
    expect(btn(p, 'Mark Completed')).toBeTruthy();
    expect(btn(p, 'Cancel Order')).toBeTruthy();
    expect(btn(p, 'Mark Out for delivery')).toBeNull();
    expect(btn(p, 'Mark Delivered')).toBeNull();
  });

  it('a delivery READY order keeps Out for delivery', async () => {
    listMock.mockResolvedValue([mk(302, 'READY', 'DELIVERY')]);
    renderMerchant();
    const p = await expand(302);
    expect(btn(p, 'Mark Completed')).toBeTruthy();
    expect(btn(p, 'Mark Out for delivery')).toBeTruthy();
    expect(btn(p, 'Cancel Order')).toBeTruthy();
    expect(btn(p, 'Mark Delivered')).toBeNull();
  });

  it('a delivery OUT_FOR_DELIVERY order offers Delivered', async () => {
    listMock.mockResolvedValue([mk(303, 'OUT_FOR_DELIVERY', 'DELIVERY')]);
    renderMerchant();
    const p = await expand(303);
    expect(btn(p, 'Mark Delivered')).toBeTruthy();
    expect(btn(p, 'Cancel Order')).toBeTruthy();
  });

  it('the early chain is the same for pickup (Pending offers Confirmed)', async () => {
    listMock.mockResolvedValue([mk(304, 'PENDING', 'PICKUP')]);
    renderMerchant();
    const p = await expand(304);
    expect(btn(p, 'Mark Confirmed')).toBeTruthy();
    expect(btn(p, 'Cancel Order')).toBeTruthy();
  });

  it('a stuck pickup OUT_FOR_DELIVERY order can still be completed or cancelled, never delivered', async () => {
    listMock.mockResolvedValue([mk(305, 'OUT_FOR_DELIVERY', 'PICKUP')]);
    renderMerchant();
    const p = await expand(305);
    expect(btn(p, 'Mark Completed')).toBeTruthy();
    expect(btn(p, 'Cancel Order')).toBeTruthy();
    expect(btn(p, 'Mark Delivered')).toBeNull();
  });

  it('a stuck pickup DELIVERED order can still be completed or cancelled', async () => {
    listMock.mockResolvedValue([mk(306, 'DELIVERED', 'PICKUP')]);
    renderMerchant();
    const p = await expand(306);
    expect(btn(p, 'Mark Completed')).toBeTruthy();
    expect(btn(p, 'Cancel Order')).toBeTruthy();
  });
});
