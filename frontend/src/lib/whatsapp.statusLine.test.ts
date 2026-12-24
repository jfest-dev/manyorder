import { describe, it, expect } from 'vitest';
import { whatsappStatusLine, whatsappSectionStatusText } from './whatsapp';
import type { OrderStatus } from './api';

const STORE = 'Kiri Brew';

// status -> expected sentence after the optional "Hi {name}! " opener (pickup).
const PICKUP_BASE: Record<OrderStatus, { withName: string; noName: string }> = {
  PENDING: {
    withName: 'Hi Mei! Here\'s your order with Kiri Brew:',
    noName: 'Your order with Kiri Brew:',
  },
  CONFIRMED: {
    withName: 'Hi Mei! Your order with Kiri Brew is confirmed.',
    noName: 'Your order with Kiri Brew is confirmed.',
  },
  PREPARING: {
    withName: 'Hi Mei! We\'re preparing your order with Kiri Brew.',
    noName: 'We\'re preparing your order with Kiri Brew.',
  },
  READY: {
    withName: 'Hi Mei! Your order with Kiri Brew is ready for pickup.',
    noName: 'Your order with Kiri Brew is ready for pickup.',
  },
  OUT_FOR_DELIVERY: {
    withName: 'Hi Mei! Your order with Kiri Brew is on its way.',
    noName: 'Your order with Kiri Brew is on its way.',
  },
  DELIVERED: {
    withName: 'Hi Mei! Your order with Kiri Brew has been delivered. Enjoy!',
    noName: 'Your order with Kiri Brew has been delivered. Enjoy!',
  },
  COMPLETED: {
    withName: 'Hi Mei! Thank you for your order with Kiri Brew.',
    noName: 'Thank you for your order with Kiri Brew.',
  },
  CANCELLED: {
    withName: 'Hi Mei! Your order with Kiri Brew has been cancelled.',
    noName: 'Your order with Kiri Brew has been cancelled.',
  },
};

describe('whatsappStatusLine: single order, every status', () => {
  (Object.keys(PICKUP_BASE) as OrderStatus[]).forEach((status) => {
    it(`${status}: with a name`, () => {
      expect(whatsappStatusLine({ status, storeName: STORE, name: 'Mei', orderType: 'PICKUP' }))
        .toBe(PICKUP_BASE[status].withName);
    });
    it(`${status}: without a name`, () => {
      expect(whatsappStatusLine({ status, storeName: STORE, name: '', orderType: 'PICKUP' }))
        .toBe(PICKUP_BASE[status].noName);
      // null/undefined name behaves like no name.
      expect(whatsappStatusLine({ status, storeName: STORE, name: null, orderType: 'PICKUP' }))
        .toBe(PICKUP_BASE[status].noName);
    });
  });
});

describe('whatsappStatusLine: READY pickup vs delivery', () => {
  it('pickup reads "ready for pickup"', () => {
    expect(whatsappStatusLine({ status: 'READY', storeName: STORE, name: 'Mei', orderType: 'PICKUP' }))
      .toBe('Hi Mei! Your order with Kiri Brew is ready for pickup.');
  });
  it('delivery reads "ready and will be on its way soon"', () => {
    expect(whatsappStatusLine({ status: 'READY', storeName: STORE, name: 'Mei', orderType: 'DELIVERY' }))
      .toBe('Hi Mei! Your order with Kiri Brew is ready and will be on its way soon.');
    expect(whatsappStatusLine({ status: 'READY', storeName: STORE, name: '', orderType: 'DELIVERY' }))
      .toBe('Your order with Kiri Brew is ready and will be on its way soon.');
  });
});

describe('whatsappStatusLine: mixed split group header', () => {
  it('with a name', () => {
    expect(whatsappStatusLine({ status: 'PENDING', storeName: STORE, name: 'Mei', orderType: 'PICKUP', mixed: true }))
      .toBe('Hi Mei! An update on your orders with Kiri Brew:');
  });
  it('without a name', () => {
    expect(whatsappStatusLine({ status: 'READY', storeName: STORE, name: '', orderType: 'DELIVERY', mixed: true }))
      .toBe('An update on your orders with Kiri Brew:');
  });
});

describe('whatsappSectionStatusText', () => {
  const cases: [OrderStatus, 'PICKUP' | 'DELIVERY', string][] = [
    ['PENDING', 'PICKUP', 'received'],
    ['CONFIRMED', 'PICKUP', 'confirmed'],
    ['PREPARING', 'PICKUP', 'preparing'],
    ['READY', 'PICKUP', 'ready for pickup'],
    ['READY', 'DELIVERY', 'ready for delivery'],
    ['OUT_FOR_DELIVERY', 'PICKUP', 'on its way'],
    ['DELIVERED', 'PICKUP', 'delivered'],
    ['COMPLETED', 'PICKUP', 'completed'],
    ['CANCELLED', 'PICKUP', 'cancelled'],
  ];
  cases.forEach(([status, type, text]) => {
    it(`${status} ${type} -> ${text}`, () => {
      expect(whatsappSectionStatusText(status, type)).toBe(text);
    });
  });
});
