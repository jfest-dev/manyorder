// @vitest-environment jsdom
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, cleanup, act } from '@testing-library/react';

const trackOrder = vi.fn();
vi.mock('../../lib/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../lib/api')>();
  return { ...actual, storefrontApi: { ...actual.storefrontApi, trackOrder: (t: string) => trackOrder(t) } };
});

import { OrderConfirmationView } from './OrderConfirmationView';
import type { GuestCheckoutResult, PublicStoreResponse } from '../../lib/api';

const TOKEN = 'tracktok123';

const result = {
  deliveryFeePending: false, orderGroupId: null, orderId: 12, storeName: 'Kiri Brew', storePhone: '+6591234567',
  paymentInstruction: null, paymentMethod: null, customerName: 'Guest', fulfilmentMethod: 'PICKUP',
  deliveryAddress: null, notes: null, orderStatus: 'PENDING', paymentStatus: 'UNPAID',
  subtotal: 10, deliveryFee: 0, discountAmount: 0, deliveryDiscount: 0, freeDelivery: false, discountCode: null,
  totalAmount: 10, createdAt: '2026-10-09T10:00:00',
  items: [{ productName: 'Latte', quantity: 2, unitPrice: 5, subtotal: 10, modifiers: [], notes: null }],
  orders: [{
    orderId: 12, kind: 'STANDARD', orderStatus: 'PENDING', paymentStatus: 'UNPAID',
    subtotal: 10, deliveryFee: 0, discountAmount: 0, deliveryDiscount: 0, freeDelivery: false, totalAmount: 10,
    items: [{ productName: 'Latte', quantity: 2, unitPrice: 5, subtotal: 10, modifiers: [], notes: null }],
  }],
  trackingToken: TOKEN,
} as unknown as GuestCheckoutResult;

const store = { currency: 'SGD', phoneNumber: '+6591234567', name: 'Kiri Brew', slug: 'kiri' } as unknown as PublicStoreResponse;

beforeEach(() => { cleanup(); trackOrder.mockReset(); });

describe('OrderConfirmationView merged page', () => {
  it('draws the progress bar from the checkout status, with no Track my order button', () => {
    render(<OrderConfirmationView result={result} store={store} onBackToShop={() => {}} />);
    // Pickup steps drawn immediately from PENDING.
    expect(screen.getByText('Received')).toBeTruthy();
    expect(screen.getByText('Confirmed')).toBeTruthy();
    expect(screen.getByText('Preparing')).toBeTruthy();
    expect(screen.getByText('Ready')).toBeTruthy();
    // The extra step is gone.
    expect(screen.queryByRole('link', { name: /Track my order/ })).toBeNull();
  });

  it('shows one bar per order for a split checkout', () => {
    const splitResult = {
      ...result,
      orders: [
        { orderId: 12, kind: 'READY', orderStatus: 'PREPARING', items: [{ productName: 'Latte', quantity: 1, unitPrice: 5, subtotal: 5, modifiers: [], notes: null }], subtotal: 5, deliveryFee: 0, discountAmount: 0, deliveryDiscount: 0, freeDelivery: false, totalAmount: 5 },
        { orderId: 13, kind: 'PREORDER', orderStatus: 'PENDING', items: [{ productName: 'Beans', quantity: 1, unitPrice: 8, subtotal: 8, modifiers: [], notes: null }], subtotal: 8, deliveryFee: 0, discountAmount: 0, deliveryDiscount: 0, freeDelivery: false, totalAmount: 8 },
      ],
    } as unknown as GuestCheckoutResult;
    render(<OrderConfirmationView result={splitResult} store={store} onBackToShop={() => {}} />);
    expect(screen.getAllByText('Received')).toHaveLength(2); // two bars
  });

  it('shows the cancelled notice when an order is cancelled', () => {
    const cancelled = { ...result, orders: [{ ...(result.orders[0]), orderStatus: 'CANCELLED' }] } as unknown as GuestCheckoutResult;
    render(<OrderConfirmationView result={cancelled} store={store} onBackToShop={() => {}} />);
    expect(screen.getByText('This order was cancelled')).toBeTruthy();
    expect(screen.queryByText('Received')).toBeNull();
  });

  it('refreshes the status from the tracking endpoint every 60 seconds', async () => {
    vi.useFakeTimers();
    try {
      trackOrder.mockResolvedValue({ orders: [{ orderNumber: 12, status: 'CANCELLED' }] });
      render(<OrderConfirmationView result={result} store={store} onBackToShop={() => {}} />);
      expect(screen.getByText('Received')).toBeTruthy(); // initial from checkout
      await act(async () => { await vi.advanceTimersByTimeAsync(60_000); });
      expect(trackOrder).toHaveBeenCalledWith(TOKEN);
      expect(screen.getByText('This order was cancelled')).toBeTruthy(); // updated live
    } finally {
      vi.useRealTimers();
    }
  });

  it('keeps the last known status when a refresh fails', async () => {
    vi.useFakeTimers();
    try {
      trackOrder.mockRejectedValue(new Error('network'));
      render(<OrderConfirmationView result={result} store={store} onBackToShop={() => {}} />);
      await act(async () => { await vi.advanceTimersByTimeAsync(60_000); });
      expect(screen.getByText('Received')).toBeTruthy(); // bar still there, nothing scary
    } finally {
      vi.useRealTimers();
    }
  });

  it('shows one Copy link button and the save line, and keeps the token out of the WhatsApp message', () => {
    render(<OrderConfirmationView result={result} store={store} onBackToShop={() => {}} />);
    expect(screen.getByLabelText('Copy link')).toBeTruthy();
    expect(screen.getByText('Save this link to check on your order later.')).toBeTruthy();
    // The old copy-number button is gone.
    expect(screen.queryByLabelText('Copy order number')).toBeNull();

    const wa = screen.getByRole('link', { name: /Message on WhatsApp/ });
    const href = wa.getAttribute('href') ?? '';
    expect(href).not.toContain(TOKEN);
    expect(href).not.toContain('/track/');
  });

  it('shows the new WhatsApp line wording', () => {
    render(<OrderConfirmationView result={result} store={store} onBackToShop={() => {}} />);
    expect(screen.getByText('Want to confirm or ask the store something? Message them on WhatsApp.')).toBeTruthy();
  });

  it('shows no Copy link and does not refresh when there is no tracking token', async () => {
    vi.useFakeTimers();
    try {
      const noToken = { ...result, trackingToken: null } as unknown as GuestCheckoutResult;
      render(<OrderConfirmationView result={noToken} store={store} onBackToShop={() => {}} />);
      expect(screen.queryByLabelText('Copy link')).toBeNull();
      expect(screen.getByText('Received')).toBeTruthy(); // bar still shows from the status
      await act(async () => { await vi.advanceTimersByTimeAsync(60_000); });
      expect(trackOrder).not.toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
    }
  });
});
