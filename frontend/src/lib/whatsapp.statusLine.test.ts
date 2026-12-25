import { describe, it, expect } from 'vitest';
import { whatsappStatusLine, whatsappSectionStatusText, whatsappRefundLine, whatsappPaymentDueLine } from './whatsapp';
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

describe('whatsappRefundLine (merchant message, refund wording)', () => {
  it('a single refunded order replaces the status line', () => {
    expect(whatsappRefundLine({ storeName: STORE, name: 'Mei', numbers: [12], paymentStatuses: ['REFUNDED'] }))
      .toBe('Hi Mei! Your order #12 with Kiri Brew has been refunded. Thank you!');
  });

  it('a refunded order with no name opens with the sentence', () => {
    expect(whatsappRefundLine({ storeName: STORE, name: '', numbers: [12], paymentStatuses: ['REFUNDED'] }))
      .toBe('Your order #12 with Kiri Brew has been refunded. Thank you!');
  });

  it('every order refunded uses the plural line', () => {
    expect(whatsappRefundLine({ storeName: STORE, name: 'Mei', numbers: [12, 13], paymentStatuses: ['REFUNDED', 'REFUNDED'] }))
      .toBe('Hi Mei! Your orders #12 and #13 with Kiri Brew have been refunded. Thank you!');
  });

  it('returns null when any order is not refunded', () => {
    expect(whatsappRefundLine({ storeName: STORE, name: 'Mei', numbers: [12, 13], paymentStatuses: ['REFUNDED', 'PAID'] }))
      .toBeNull();
  });
});

describe('whatsappPaymentDueLine (merchant message, please-pay line)', () => {
  const due = (statuses: OrderStatus[], paymentStatuses: string[], total = 12.5) =>
    whatsappPaymentDueLine({ statuses, paymentStatuses, currency: 'SGD', total });

  it('an unpaid order at a collect stage asks for payment with the total', () => {
    expect(due(['READY'], ['UNPAID'])).toBe('Your total is S$12.50. Please send payment when you can. Thank you!');
  });

  it('shows for DELIVERED, OUT_FOR_DELIVERY and COMPLETED too', () => {
    expect(due(['OUT_FOR_DELIVERY'], ['UNPAID'])).not.toBeNull();
    expect(due(['DELIVERED'], ['UNPAID'])).not.toBeNull();
    expect(due(['COMPLETED'], ['UNPAID'])).not.toBeNull();
  });

  it('is silent before READY', () => {
    expect(due(['PENDING'], ['UNPAID'])).toBeNull();
    expect(due(['CONFIRMED'], ['UNPAID'])).toBeNull();
    expect(due(['PREPARING'], ['UNPAID'])).toBeNull();
  });

  it('is silent when the order is paid or refunded', () => {
    expect(due(['READY'], ['PAID'])).toBeNull();
    expect(due(['COMPLETED'], ['REFUNDED'])).toBeNull();
  });

  it('a split group shows the combined total only when every order is unpaid at a collect stage', () => {
    expect(due(['READY', 'COMPLETED'], ['UNPAID', 'UNPAID'], 20)).toBe('Your total is S$20.00. Please send payment when you can. Thank you!');
    // One order still being prepared: no line.
    expect(due(['READY', 'PREPARING'], ['UNPAID', 'UNPAID'], 20)).toBeNull();
    // One order already paid: no line.
    expect(due(['READY', 'COMPLETED'], ['UNPAID', 'PAID'], 20)).toBeNull();
  });
});
