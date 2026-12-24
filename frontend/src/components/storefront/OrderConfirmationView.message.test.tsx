// @vitest-environment jsdom
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';

vi.mock('../../lib/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../lib/api')>();
  // No tracking token in these fixtures, so trackOrder is never called; stub it anyway.
  return { ...actual, storefrontApi: { ...actual.storefrontApi, trackOrder: vi.fn() } };
});

import { OrderConfirmationView } from './OrderConfirmationView';
import type { GuestCheckoutResult, PublicStoreResponse } from '../../lib/api';

const item = { productName: 'Latte', quantity: 2, unitPrice: 5, subtotal: 10, modifiers: [], notes: null };

const base = {
  deliveryFeePending: false, orderGroupId: null, orderId: 12, storeName: 'Kiri Brew', storePhone: '+6591234567',
  paymentInstruction: null, paymentMethod: null, customerName: 'Guest', fulfilmentMethod: 'PICKUP',
  deliveryAddress: null, notes: null, orderStatus: 'PENDING', paymentStatus: 'UNPAID',
  subtotal: 10, deliveryFee: 0, discountAmount: 0, deliveryDiscount: 0, freeDelivery: false, discountCode: null,
  totalAmount: 10, createdAt: '2026-10-09T10:00:00',
  items: [item],
  orders: [{
    orderId: 12, kind: 'STANDARD', orderStatus: 'PENDING', paymentStatus: 'UNPAID',
    subtotal: 10, deliveryFee: 0, discountAmount: 0, deliveryDiscount: 0, freeDelivery: false, totalAmount: 10,
    items: [item],
  }],
  trackingToken: null,
};

const store = { currency: 'SGD', phoneNumber: '+6591234567', name: 'Kiri Brew', slug: 'kiri' } as unknown as PublicStoreResponse;

const result = (over: Partial<GuestCheckoutResult>): GuestCheckoutResult =>
  ({ ...base, ...over } as unknown as GuestCheckoutResult);

function hrefLines(): string[] {
  const link = screen.getByRole('link', { name: /Message on WhatsApp/i });
  const href = link.getAttribute('href') ?? '';
  return decodeURIComponent(href.split('text=')[1] || '').split('\n');
}

beforeEach(() => { cleanup(); });

describe('OrderConfirmationView WhatsApp first line follows the status', () => {
  it('a fresh single order (PENDING) reads "I just placed order #12"', () => {
    render(<OrderConfirmationView result={result({})} store={store} onBackToShop={() => {}} />);
    expect(hrefLines()[0]).toBe('Hi Kiri Brew, I just placed order #12. Thank you!');
  });

  it('a fresh split order (both PENDING) names both orders', () => {
    const split = result({
      orderGroupId: 'g1',
      orders: [
        { ...base.orders[0], orderId: 12, orderStatus: 'PENDING' },
        { ...base.orders[0], orderId: 13, orderStatus: 'PENDING' },
      ] as GuestCheckoutResult['orders'],
    });
    render(<OrderConfirmationView result={split} store={store} onBackToShop={() => {}} />);
    expect(hrefLines()[0]).toBe('Hi Kiri Brew, I just placed orders #12 and #13. Thank you!');
  });

  it('a looked-up cancelled order reads the cancelled line', () => {
    const cancelled = result({
      orderStatus: 'CANCELLED',
      orders: [{ ...base.orders[0], orderStatus: 'CANCELLED' }] as GuestCheckoutResult['orders'],
    });
    render(<OrderConfirmationView result={cancelled} store={store} onBackToShop={() => {}} heading="Your order" />);
    expect(hrefLines()[0]).toBe('Hi Kiri Brew, I noticed my order #12 was cancelled. Could you let me know what happened? Thank you!');
  });

  it('a looked-up split order at different statuses uses the check-in line', () => {
    const mixed = result({
      orderGroupId: 'g2',
      orderStatus: 'PREPARING',
      orders: [
        { ...base.orders[0], orderId: 12, orderStatus: 'PREPARING' },
        { ...base.orders[0], orderId: 13, orderStatus: 'READY' },
      ] as GuestCheckoutResult['orders'],
    });
    render(<OrderConfirmationView result={mixed} store={store} onBackToShop={() => {}} heading="Your order" />);
    expect(hrefLines()[0]).toBe("Hi Kiri Brew, I'm checking in on my orders #12 and #13. Thank you!");
  });

  it('the summary lines below the first line are unchanged', () => {
    render(<OrderConfirmationView result={result({})} store={store} onBackToShop={() => {}} />);
    const lines = hrefLines();
    // First line is the status greeting, then a blank line, then the unchanged summary + details.
    expect(lines[1]).toBe('');
    expect(lines).toContain('Order #12');
    expect(lines).toContain('• 2 × Latte: S$10.00');
    expect(lines).toContain('Subtotal: S$10.00');
    expect(lines).toContain('Total: S$10.00');
    expect(lines).toContain('Fulfilment: Pickup');
    expect(lines).toContain('Name: Guest');
  });
});
