import { describe, it, expect } from 'vitest';
import { whatsappCustomerMessage, type WaCustomerOrder } from './whatsapp';

const STORE = 'Kiri Brew';

function msg(orderType: string, orders: WaCustomerOrder[]): string {
  return whatsappCustomerMessage({ storeName: STORE, orderType, orders });
}
const one = (status: string): WaCustomerOrder[] => [{ number: 12, status }];
const two = (a: string, b: string = a): WaCustomerOrder[] => [{ number: 12, status: a }, { number: 13, status: b }];

describe('whatsappCustomerMessage: single order per status', () => {
  it('PENDING', () => {
    expect(msg('PICKUP', one('PENDING'))).toBe('Hi Kiri Brew, I just placed order #12. Thank you!');
  });
  it('CONFIRMED', () => {
    expect(msg('PICKUP', one('CONFIRMED'))).toBe('Hi Kiri Brew, thanks for confirming my order #12!');
  });
  it('PREPARING', () => {
    expect(msg('PICKUP', one('PREPARING'))).toBe('Hi Kiri Brew, thanks for preparing my order #12!');
  });
  it('READY pickup is a collect line', () => {
    expect(msg('PICKUP', one('READY'))).toBe("Hi Kiri Brew, I'll come to collect my order #12. Thank you!");
  });
  it('READY delivery notes it is ready for delivery', () => {
    expect(msg('DELIVERY', one('READY'))).toBe('Hi Kiri Brew, I saw my order #12 is ready for delivery. Thank you!');
  });
  it('OUT_FOR_DELIVERY delivery notes it is on its way', () => {
    expect(msg('DELIVERY', one('OUT_FOR_DELIVERY'))).toBe('Hi Kiri Brew, I saw my order #12 is on its way. Thank you!');
  });
  it('OUT_FOR_DELIVERY on a pickup order falls back to the check-in line', () => {
    expect(msg('PICKUP', one('OUT_FOR_DELIVERY'))).toBe("Hi Kiri Brew, I'm checking in on my order #12. Thank you!");
  });
  it('DELIVERED', () => {
    expect(msg('DELIVERY', one('DELIVERED'))).toBe('Hi Kiri Brew, I received my order #12. Thank you!');
  });
  it('COMPLETED', () => {
    expect(msg('PICKUP', one('COMPLETED'))).toBe('Hi Kiri Brew, thank you for my order #12!');
  });
  it('CANCELLED', () => {
    expect(msg('PICKUP', one('CANCELLED')))
      .toBe('Hi Kiri Brew, I noticed my order #12 was cancelled. Could you let me know what happened? Thank you!');
  });
  it('an unknown status falls back to the check-in line', () => {
    expect(msg('PICKUP', one('SOMETHING_NEW'))).toBe("Hi Kiri Brew, I'm checking in on my order #12. Thank you!");
  });
});

describe('whatsappCustomerMessage: several orders sharing a status (plural)', () => {
  it('PENDING', () => {
    expect(msg('PICKUP', two('PENDING'))).toBe('Hi Kiri Brew, I just placed orders #12 and #13. Thank you!');
  });
  it('CONFIRMED', () => {
    expect(msg('PICKUP', two('CONFIRMED'))).toBe('Hi Kiri Brew, thanks for confirming my orders #12 and #13!');
  });
  it('PREPARING', () => {
    expect(msg('PICKUP', two('PREPARING'))).toBe('Hi Kiri Brew, thanks for preparing my orders #12 and #13!');
  });
  it('READY pickup', () => {
    expect(msg('PICKUP', two('READY'))).toBe("Hi Kiri Brew, I'll come to collect my orders #12 and #13. Thank you!");
  });
  it('READY delivery', () => {
    expect(msg('DELIVERY', two('READY'))).toBe('Hi Kiri Brew, I saw my orders #12 and #13 are ready for delivery. Thank you!');
  });
  it('OUT_FOR_DELIVERY delivery', () => {
    expect(msg('DELIVERY', two('OUT_FOR_DELIVERY'))).toBe('Hi Kiri Brew, I saw my orders #12 and #13 are on their way. Thank you!');
  });
  it('DELIVERED', () => {
    expect(msg('DELIVERY', two('DELIVERED'))).toBe('Hi Kiri Brew, I received my orders #12 and #13. Thank you!');
  });
  it('COMPLETED', () => {
    expect(msg('PICKUP', two('COMPLETED'))).toBe('Hi Kiri Brew, thank you for my orders #12 and #13!');
  });
  it('CANCELLED', () => {
    expect(msg('PICKUP', two('CANCELLED')))
      .toBe('Hi Kiri Brew, I noticed my orders #12 and #13 were cancelled. Could you let me know what happened? Thank you!');
  });
});

describe('whatsappCustomerMessage: several orders at different statuses', () => {
  it('uses the neutral check-in line', () => {
    expect(msg('PICKUP', two('PREPARING', 'READY')))
      .toBe("Hi Kiri Brew, I'm checking in on my orders #12 and #13. Thank you!");
  });
  it('a mix that includes a cancelled order also uses the check-in line', () => {
    expect(msg('DELIVERY', two('DELIVERED', 'CANCELLED')))
      .toBe("Hi Kiri Brew, I'm checking in on my orders #12 and #13. Thank you!");
  });
  it('an empty list uses the no-number check-in line', () => {
    expect(msg('PICKUP', [])).toBe("Hi Kiri Brew, I'm checking in on my order. Thank you!");
  });
});

describe('whatsappCustomerMessage: refund wording takes priority over status', () => {
  it('a single refunded order asks about the refund', () => {
    expect(msg('PICKUP', [{ number: 12, status: 'CANCELLED', paymentStatus: 'REFUNDED' }]))
      .toBe('Hi Kiri Brew, I saw my order #12 was refunded. Could you let me know what happened? Thank you!');
  });
  it('refunded beats the order status even on a completed order', () => {
    expect(msg('DELIVERY', [{ number: 12, status: 'COMPLETED', paymentStatus: 'REFUNDED' }]))
      .toBe('Hi Kiri Brew, I saw my order #12 was refunded. Could you let me know what happened? Thank you!');
  });
  it('both refunded orders use the plural refund line', () => {
    expect(msg('PICKUP', [
      { number: 12, status: 'CANCELLED', paymentStatus: 'REFUNDED' },
      { number: 13, status: 'COMPLETED', paymentStatus: 'REFUNDED' },
    ])).toBe('Hi Kiri Brew, I saw my orders #12 and #13 were refunded. Could you let me know what happened? Thank you!');
  });
  it('a mix of refunded and not refunded does not use the refund line', () => {
    const out = msg('PICKUP', [
      { number: 12, status: 'CANCELLED', paymentStatus: 'REFUNDED' },
      { number: 13, status: 'PENDING', paymentStatus: 'PAID' },
    ]);
    expect(out).not.toContain('refunded');
    // Different statuses, so it falls back to the neutral check-in line.
    expect(out).toBe("Hi Kiri Brew, I'm checking in on my orders #12 and #13. Thank you!");
  });
  it('a paid order still uses the status wording, not the refund line', () => {
    expect(msg('PICKUP', [{ number: 12, status: 'PENDING', paymentStatus: 'PAID' }]))
      .toBe('Hi Kiri Brew, I just placed order #12. Thank you!');
  });
});

describe('whatsappCustomerMessage: order number list formatting', () => {
  it('one order', () => {
    expect(msg('PICKUP', [{ number: 12, status: 'PENDING' }]))
      .toContain('order #12.');
  });
  it('two orders', () => {
    expect(msg('PICKUP', [{ number: 12, status: 'PENDING' }, { number: 13, status: 'PENDING' }]))
      .toContain('orders #12 and #13.');
  });
  it('three orders', () => {
    expect(msg('PICKUP', [{ number: 12, status: 'PENDING' }, { number: 13, status: 'PENDING' }, { number: 14, status: 'PENDING' }]))
      .toContain('orders #12, #13 and #14.');
  });
});
