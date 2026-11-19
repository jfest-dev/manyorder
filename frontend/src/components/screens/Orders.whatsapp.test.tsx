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

describe('Orders — table column layout', () => {
  it('lays the header and rows on one shared template, with an Order column wide enough for its tags', async () => {
    renderOrders();
    await screen.findByText('Mei');

    const head = document.querySelector('.orders-head') as HTMLElement;
    const row = document.querySelector('.orders-row') as HTMLElement;
    expect(head).toBeTruthy();
    expect(row).toBeTruthy();

    // Header and rows use the exact same column template, so columns can never drift apart.
    const headCols = head.style.gridTemplateColumns;
    expect(row.style.gridTemplateColumns).toBe(headCols);

    // The first (Order) column is wide enough to hold the order number together with its
    // small tags (the "New" marker and the ~86px channel tag), so a tag is laid out inside
    // the column instead of spilling into the Customer column. The old 78px only fit the
    // bare number.
    const firstTrack = parseInt(headCols.split(/\s+/)[0], 10);
    expect(firstTrack).toBeGreaterThanOrEqual(90);
  });
});

describe('Orders — WhatsApp request ref', () => {
  it('shows a plain WhatsApp tag (no reference code) on the converted order row, and none for a plain order', async () => {
    renderOrders();
    await screen.findByText('Mei');
    // The row carries a small "WhatsApp" tag that names only the channel.
    const tag = screen.getByTitle('From WhatsApp request');
    expect(tag.textContent).toBe('WhatsApp');
    // The reference code is NOT on the row (it lives in the order detail).
    expect(screen.queryByText('KB-7Q4F2M')).toBeNull();
    // The plain order carries no channel tag.
    expect(screen.getByText('Sam')).toBeTruthy();
    expect(screen.getAllByTitle('From WhatsApp request')).toHaveLength(1);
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

  it('shows the WhatsApp ref only in the expanded detail (never on the row)', async () => {
    const user = userEvent.setup();
    renderOrders();
    await screen.findByText('Mei');

    await user.click(screen.getByText('Mei'));
    expect(screen.getByText('WhatsApp ref')).toBeTruthy();
    // The ref appears once: in the detail value only, not on the collapsed row.
    expect(screen.getAllByText('KB-7Q4F2M')).toHaveLength(1);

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
