import { describe, it, expect } from 'vitest';
import type { OrderResponse, OrderItemResponse, OrderStatus, PaymentStatus } from './api';
import { computeOrderStats, ordersInDateRange, topProductsByUnits, dailyRevenueSeries, ordersDateSpan, dayCountInclusive, orderStatusCounts } from './orderStats';

// --- fixtures --------------------------------------------------------------

function item(overrides: Partial<OrderItemResponse> = {}): OrderItemResponse {
  return {
    productId: 1, productName: 'Milk Tea', quantity: 1,
    price: 10, unitPrice: 10, lineSubtotal: 10, modifiers: [], notes: null,
    ...overrides,
  };
}

let seq = 0;
function order(overrides: Partial<OrderResponse> = {}): OrderResponse {
  const status: OrderStatus = overrides.status ?? 'COMPLETED';
  const paymentStatus: PaymentStatus = overrides.paymentStatus ?? 'PAID';
  return {
    id: ++seq, customerId: null, customerName: null, merchantId: 1, merchantName: 'S',
    status, paymentStatus, paymentMethod: null, paymentReference: null,
    orderType: 'PICKUP', contactName: null, contactPhone: null, contactEmail: null,
    deliveryAddress: null, notes: null, createdAt: '2026-09-13T00:00:00Z',
    subtotal: 0, deliveryFee: 0, deliveryFeePending: false, discountAmount: 0,
    discountCode: null, orderGroupId: null, totalAmount: 0, source: 'STOREFRONT', customerTags: [], items: [],
    ...overrides,
  };
}

// --- computeOrderStats -----------------------------------------------------

describe('computeOrderStats', () => {
  it('counts a sale as a paid order that is not cancelled, whatever its status', () => {
    const orders = [
      order({ status: 'PENDING', paymentStatus: 'PAID', totalAmount: 10 }),      // paid pending: a sale
      order({ status: 'COMPLETED', paymentStatus: 'UNPAID', totalAmount: 20 }),  // finished but unpaid: not a sale
      order({ status: 'CANCELLED', paymentStatus: 'PAID', totalAmount: 30 }),    // cancelled: not a sale
      order({ status: 'COMPLETED', paymentStatus: 'REFUNDED', totalAmount: 40 }),// refunded: not a sale
      order({ status: 'DELIVERED', paymentStatus: 'PAID', totalAmount: 50 }),    // paid delivered: a sale
    ];
    const s = computeOrderStats(orders);
    expect(s.totalRevenue).toBe(60);
    expect(s.totalOrders).toBe(5);
  });

  it('counts refunded amount by payment status, independent of order status', () => {
    const orders = [
      order({ status: 'COMPLETED', paymentStatus: 'REFUNDED', totalAmount: 30 }),
      order({ status: 'CANCELLED', paymentStatus: 'REFUNDED', totalAmount: 20 }),
      order({ status: 'COMPLETED', paymentStatus: 'PAID', totalAmount: 70 }),
    ];
    const s = computeOrderStats(orders);
    expect(s.refundedAmount).toBe(50);
  });

  it('sums To collect from unpaid orders that are not cancelled', () => {
    const orders = [
      order({ status: 'PENDING', paymentStatus: 'UNPAID', totalAmount: 10 }),
      order({ status: 'READY', paymentStatus: 'UNPAID', totalAmount: 20 }),
      order({ status: 'CANCELLED', paymentStatus: 'UNPAID', totalAmount: 99 }), // cancelled: excluded
      order({ status: 'PENDING', paymentStatus: 'PAID', totalAmount: 5 }),      // paid: not owed
    ];
    expect(computeOrderStats(orders).toCollect).toBe(30);
  });

  it('counts cancelled orders', () => {
    const orders = [
      order({ status: 'CANCELLED' }),
      order({ status: 'CANCELLED' }),
      order({ status: 'COMPLETED' }),
    ];
    expect(computeOrderStats(orders).cancelledCount).toBe(2);
  });

  it('returns zeros for an empty list', () => {
    expect(computeOrderStats([])).toEqual({
      totalRevenue: 0, totalOrders: 0, refundedAmount: 0, cancelledCount: 0, toCollect: 0,
    });
  });
});

// --- ordersInDateRange -----------------------------------------------------

describe('ordersInDateRange', () => {
  // Local-time construction so the local-date key matches these calendar days.
  const at = (y: number, m: number, d: number, h = 12) => new Date(y, m - 1, d, h, 0, 0).toISOString();
  const orders = [
    order({ createdAt: at(2026, 9, 1) }),
    order({ createdAt: at(2026, 9, 10) }),
    order({ createdAt: at(2026, 9, 14) }),
    order({ createdAt: at(2026, 9, 20) }),
  ];

  it('includes orders within the range and excludes those outside', () => {
    // 09-05..09-15 contains the 10th and 14th; the 1st and 20th are outside.
    expect(ordersInDateRange(orders, '2026-09-05', '2026-09-15')).toHaveLength(2);
  });

  it('is inclusive on both boundaries', () => {
    // 1st and 14th are the exact bounds; both included, the 20th excluded.
    expect(ordersInDateRange(orders, '2026-09-01', '2026-09-14')).toHaveLength(3);
  });

  it('treats start === end as a valid single day', () => {
    expect(ordersInDateRange(orders, '2026-09-10', '2026-09-10')).toHaveLength(1);
    expect(ordersInDateRange(orders, '2026-09-11', '2026-09-11')).toHaveLength(0);
  });

  it('includes an order whose time is late on the end date (date-level, not time-level)', () => {
    const late = order({ createdAt: at(2026, 9, 14, 23) }); // 11pm on the end date
    expect(ordersInDateRange([late], '2026-09-14', '2026-09-14')).toHaveLength(1);
  });

  it('returns [] when start is after end', () => {
    expect(ordersInDateRange(orders, '2026-09-20', '2026-09-01')).toEqual([]);
  });

  it('returns [] when either bound is missing', () => {
    expect(ordersInDateRange(orders, '', '2026-09-14')).toEqual([]);
    expect(ordersInDateRange(orders, '2026-09-01', '')).toEqual([]);
  });

  it('excludes an unparseable createdAt', () => {
    expect(ordersInDateRange([order({ createdAt: 'nope' })], '2026-09-01', '2026-09-30')).toEqual([]);
  });
});

// --- topProductsByUnits ----------------------------------------------------

describe('topProductsByUnits', () => {
  it('sums quantity per product on fulfilled lines, ranks desc, drops zeros', () => {
    const orders = [
      order({ status: 'COMPLETED', items: [item({ productName: 'Latte', quantity: 3 }), item({ productName: 'Bun', quantity: 1 })] }),
      order({ status: 'DELIVERED', items: [item({ productName: 'Latte', quantity: 2 })] }),
      order({ status: 'PENDING', paymentStatus: 'UNPAID', items: [item({ productName: 'Ghost', quantity: 99 })] }), // unpaid: not a sale, ignored
    ];
    const top = topProductsByUnits(orders);
    expect(top).toEqual([
      { productName: 'Latte', units: 5 },
      { productName: 'Bun', units: 1 },
    ]);
  });

  it('groups by name snapshot even when the underlying productId differs (deleted/re-added)', () => {
    const orders = [
      order({ status: 'COMPLETED', items: [item({ productId: 1, productName: 'Kaya Toast', quantity: 2 })] }),
      order({ status: 'COMPLETED', items: [item({ productId: null as any, productName: 'Kaya Toast', quantity: 3 })] }),
    ];
    expect(topProductsByUnits(orders)).toEqual([{ productName: 'Kaya Toast', units: 5 }]);
  });

  it('respects the limit and breaks ties alphabetically', () => {
    const orders = [
      order({ status: 'COMPLETED', items: [
        item({ productName: 'Cherry', quantity: 1 }),
        item({ productName: 'Apple', quantity: 1 }),
        item({ productName: 'Banana', quantity: 1 }),
      ] }),
    ];
    expect(topProductsByUnits(orders, 2)).toEqual([
      { productName: 'Apple', units: 1 },
      { productName: 'Banana', units: 1 },
    ]);
  });

  it('returns an empty list when there are no fulfilled sales', () => {
    expect(topProductsByUnits([order({ status: 'PENDING', paymentStatus: 'UNPAID', items: [item()] })])).toEqual([]);
  });
});

// --- dailyRevenueSeries (the Overview chart feed) --------------------------

describe('dailyRevenueSeries', () => {
  it('daily revenue sums to the Total Revenue stat card for the same range', () => {
    const orders = [
      order({ status: 'COMPLETED', totalAmount: 100, createdAt: '2026-09-10T06:00:00Z' }),
      order({ status: 'DELIVERED', totalAmount: 50, createdAt: '2026-09-11T06:00:00Z' }),
      order({ status: 'PENDING', paymentStatus: 'UNPAID', totalAmount: 999, createdAt: '2026-09-11T06:00:00Z' }), // unpaid: not a sale
      order({ status: 'CANCELLED', totalAmount: 40, createdAt: '2026-09-12T06:00:00Z' }), // cancelled: not a sale
    ];
    const from = '2026-01-01';
    const to = '2026-12-31';
    const statCard = computeOrderStats(ordersInDateRange(orders, from, to)).totalRevenue;
    const chartTotal = dailyRevenueSeries(orders, from, to).reduce((s, d) => s + d.revenue, 0);
    expect(chartTotal).toBe(statCard);
    expect(chartTotal).toBe(150);
  });

  it('has one zero-filled point per calendar day in the inclusive range', () => {
    const series = dailyRevenueSeries([], '2026-09-10', '2026-09-12');
    expect(series.map((d) => d.date)).toEqual(['2026-09-10', '2026-09-11', '2026-09-12']);
    expect(series.every((d) => d.revenue === 0 && d.orders === 0)).toBe(true);
  });

  it('returns [] for an invalid range', () => {
    expect(dailyRevenueSeries([], '2026-09-12', '2026-09-10')).toEqual([]);
  });
});

describe('dayCountInclusive', () => {
  it('counts inclusive calendar days', () => {
    expect(dayCountInclusive('2026-09-10', '2026-09-10')).toBe(1);
    expect(dayCountInclusive('2026-09-10', '2026-09-12')).toBe(3);
    expect(dayCountInclusive('2026-01-01', '2027-03-01')).toBeGreaterThan(400);
    expect(dayCountInclusive('', 'x')).toBe(0);
  });
});

describe('ordersDateSpan', () => {
  it('returns the earliest and latest local day, or null when empty', () => {
    expect(ordersDateSpan([])).toBeNull();
    const span = ordersDateSpan([
      order({ createdAt: '2026-09-11T06:00:00Z' }),
      order({ createdAt: '2026-09-09T06:00:00Z' }),
    ]);
    expect(span).not.toBeNull();
    expect((span as { start: string; end: string }).start <= (span as { start: string; end: string }).end).toBe(true);
  });
});

describe('orderStatusCounts', () => {
  it('groups orders by status, most common first', () => {
    const rows = orderStatusCounts([
      order({ status: 'COMPLETED' }),
      order({ status: 'COMPLETED' }),
      order({ status: 'PENDING' }),
    ]);
    expect(rows[0]).toEqual({ status: 'COMPLETED', count: 2 });
    expect(rows.find((r) => r.status === 'PENDING')?.count).toBe(1);
  });
});
