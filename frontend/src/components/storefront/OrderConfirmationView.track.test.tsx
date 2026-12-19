// @vitest-environment jsdom
import { describe, it, expect, beforeEach } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';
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

beforeEach(() => cleanup());

describe('OrderConfirmationView tracking link', () => {
  it('offers a Track my order button that opens the tracking page in the same tab', () => {
    render(<OrderConfirmationView result={result} store={store} onBackToShop={() => {}} />);

    const track = screen.getByRole('link', { name: /Track my order/ });
    expect(track.getAttribute('href')).toBe(`${window.location.origin}/track/${TOKEN}`);
    // Same tab: no target="_blank".
    expect(track.getAttribute('target')).toBeNull();
  });

  it('shows the one grey save line and a plain Copy link button', () => {
    render(<OrderConfirmationView result={result} store={store} onBackToShop={() => {}} />);

    expect(screen.getByText('Save this link or take a screenshot. You can come back to it any time.')).toBeTruthy();
    expect(screen.getByLabelText('Copy link')).toBeTruthy();
  });

  it('drops the old tracking lines', () => {
    render(<OrderConfirmationView result={result} store={store} onBackToShop={() => {}} />);
    expect(screen.queryByText('Track your order anytime with this link.')).toBeNull();
    expect(screen.queryByText('Screenshot this page to keep your order number.')).toBeNull();
  });

  it('shows no Track button and no save line when there is no tracking token', () => {
    const noToken = { ...result, trackingToken: null } as unknown as GuestCheckoutResult;
    render(<OrderConfirmationView result={noToken} store={store} onBackToShop={() => {}} />);
    expect(screen.queryByRole('link', { name: /Track my order/ })).toBeNull();
    expect(screen.queryByText('Save this link or take a screenshot. You can come back to it any time.')).toBeNull();
    expect(screen.queryByLabelText('Copy link')).toBeNull();
  });

  it('shows both order numbers and one Track button for a split checkout', () => {
    const splitResult = {
      ...result,
      orders: [
        {
          orderId: 12, kind: 'STANDARD', orderStatus: 'PENDING', paymentStatus: 'UNPAID',
          subtotal: 10, deliveryFee: 0, discountAmount: 0, deliveryDiscount: 0, freeDelivery: false, totalAmount: 10,
          items: [{ productName: 'Latte', quantity: 2, unitPrice: 5, subtotal: 10, modifiers: [], notes: null }],
        },
        {
          orderId: 13, kind: 'PREORDER', orderStatus: 'PENDING', paymentStatus: 'UNPAID',
          subtotal: 8, deliveryFee: 0, discountAmount: 0, deliveryDiscount: 0, freeDelivery: false, totalAmount: 8,
          items: [{ productName: 'Beans', quantity: 1, unitPrice: 8, subtotal: 8, modifiers: [], notes: null }],
        },
      ],
    } as unknown as GuestCheckoutResult;
    render(<OrderConfirmationView result={splitResult} store={store} onBackToShop={() => {}} />);
    expect(screen.getByText('#12 and #13')).toBeTruthy();
    expect(screen.getAllByRole('link', { name: /Track my order/ })).toHaveLength(1);
  });

  it('uses the outlined WhatsApp button and keeps the token out of the message', () => {
    render(<OrderConfirmationView result={result} store={store} onBackToShop={() => {}} />);
    const wa = screen.getByRole('link', { name: /Message on WhatsApp/ });
    const href = wa.getAttribute('href') ?? '';
    expect(href).not.toContain(TOKEN);
    expect(href).not.toContain('/track/');
    // Outlined style: white fill, green border, WhatsApp-dark text (DOM reports hex as rgb).
    const waStyle = wa.getAttribute('style') ?? '';
    expect(waStyle).toContain('1.5px solid rgb(37, 211, 102)');
    expect(waStyle).toContain('background: white');
    expect(waStyle).toContain('rgb(7, 94, 84)');
  });
});
