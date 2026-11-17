// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, cleanup, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';

const listMock = vi.fn();

vi.mock('../../lib/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../lib/api')>();
  return {
    ...actual,
    ordersApi: {
      ...actual.ordersApi,
      list: () => listMock(),
    },
  };
});

import { Orders } from './Orders';
import type { OrderResponse } from '../../lib/api';
import type { Store } from '../../App';

const base = {
  customerId: null, customerName: null, merchantId: 1, merchantName: 'Kiri Brew',
  status: 'PENDING', paymentStatus: 'UNPAID', paymentMethod: null, paymentReference: null,
  orderType: 'PICKUP', contactEmail: null, deliveryAddress: null, notes: null,
  createdAt: '2026-11-08T00:00:00Z', subtotal: 10, deliveryFee: 0, deliveryFeePending: false,
  discountAmount: 0, deliveryDiscount: 0, discountCode: null, orderGroupId: null, totalAmount: 10,
  source: 'MANUAL', customerTags: [], items: [],
};

// One order converted from a WhatsApp request (carries a ref), one plain order.
const FROM_REQUEST = { ...base, id: 501, contactName: 'Mei', contactPhone: '+6590000001', whatsappRef: 'KB-7Q4F2M' } as unknown as OrderResponse;
const PLAIN = { ...base, id: 502, contactName: 'Sam', contactPhone: '+6590000002', whatsappRef: null } as unknown as OrderResponse;

const STORE = { id: '1', name: 'Kiri Brew', slug: 'kiri', color: '#000', currency: 'SGD' } as Store;

const renderOrders = () => render(<MemoryRouter><Orders store={STORE} onNavigate={() => {}} /></MemoryRouter>);

beforeEach(() => {
  cleanup();
  listMock.mockReset().mockResolvedValue([FROM_REQUEST, PLAIN]);
  window.matchMedia = window.matchMedia || ((q: string) => ({
    matches: false, media: q, onchange: null,
    addEventListener: () => {}, removeEventListener: () => {},
    addListener: () => {}, removeListener: () => {}, dispatchEvent: () => false,
  } as unknown as MediaQueryList));
});

describe('Orders — WhatsApp request ref', () => {
  it('shows a WhatsApp badge with the reference on the converted order row, and none for a plain order', async () => {
    renderOrders();
    await screen.findByText('Mei');
    // The ref shows as a badge on the WhatsApp order's row.
    const badge = screen.getByText('KB-7Q4F2M');
    expect(badge).toBeTruthy();
    expect(badge.getAttribute('title')).toContain('WhatsApp request KB-7Q4F2M');
    // The plain order carries no ref anywhere.
    expect(screen.getByText('Sam')).toBeTruthy();
  });

  it('searching the ref code filters to the converted order only', async () => {
    const user = userEvent.setup();
    renderOrders();
    await screen.findByText('Mei');
    expect(screen.getByText('Sam')).toBeTruthy();

    await user.type(screen.getByLabelText('Search orders'), 'KB-7Q4F2M');
    expect(screen.getByText('Mei')).toBeTruthy();
    expect(screen.queryByText('Sam')).toBeNull();
  });

  it('shows the WhatsApp ref in the expanded detail too (row badge + detail row)', async () => {
    const user = userEvent.setup();
    renderOrders();
    await screen.findByText('Mei');

    await user.click(screen.getByText('Mei'));
    expect(screen.getByText('WhatsApp ref')).toBeTruthy();
    // Now the ref is present twice: the row badge and the detail value.
    expect(screen.getAllByText('KB-7Q4F2M')).toHaveLength(2);

    await user.click(screen.getByText('Sam'));
    // The plain order has no ref row.
    expect(screen.getAllByText('WhatsApp ref')).toHaveLength(1);
  });

  it('the Source → WhatsApp filter keeps only WhatsApp-request orders', async () => {
    const user = userEvent.setup();
    renderOrders();
    await screen.findByText('Mei');

    await user.click(screen.getByRole('button', { name: /Filters/ }));
    const panel = screen.getByRole('dialog', { name: 'Filters' });
    await user.click(within(panel).getByRole('button', { name: /WhatsApp \(1\)/ }));
    // Close the panel to see the list.
    await user.click(within(panel).getByRole('button', { name: /Show 1 order/ }));

    expect(screen.getByText('Mei')).toBeTruthy();
    expect(screen.queryByText('Sam')).toBeNull();
    // A removable chip summarises the active filter.
    expect(screen.getByRole('button', { name: 'Remove WhatsApp' })).toBeTruthy();
  });
});
