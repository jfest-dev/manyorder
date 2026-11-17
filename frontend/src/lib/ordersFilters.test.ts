import { describe, it, expect } from 'vitest';
import {
  sourceOf, isNewOrder, matchesFilters, activeFilterCount, hasAnyFilter,
  countForStatus, countForPayment, countForType, countForSource, toggle, filterChips,
  EMPTY_FILTERS, type OrderFilters,
} from './ordersFilters';
import type { OrderResponse } from './api';

const order = (o: Partial<OrderResponse>): OrderResponse => ({
  id: 1, status: 'PENDING', paymentStatus: 'UNPAID', orderType: 'PICKUP', source: 'STOREFRONT',
  contactName: 'A', contactPhone: '9', items: [], totalAmount: 0, subtotal: 0, deliveryFee: 0,
  discountAmount: 0, createdAt: '2026-07-01T00:00:00', customerTags: [], whatsappRef: null,
  ...o,
} as unknown as OrderResponse);

const ORDERS: OrderResponse[] = [
  order({ id: 1, status: 'PENDING', source: 'STOREFRONT', paymentStatus: 'UNPAID', orderType: 'PICKUP' }),      // NEW, app
  order({ id: 2, status: 'CONFIRMED', source: 'STOREFRONT', paymentStatus: 'PAID', orderType: 'DELIVERY', whatsappRef: 'WA-123' }), // whatsapp
  order({ id: 3, status: 'COMPLETED', source: 'MANUAL', paymentStatus: 'PAID', orderType: 'PICKUP' }),          // manual
  order({ id: 4, status: 'PENDING', source: 'MANUAL', paymentStatus: 'UNPAID', orderType: 'DELIVERY' }),        // manual, pending (not NEW: not storefront)
];

const f = (o: Partial<OrderFilters>): OrderFilters => ({ ...EMPTY_FILTERS, ...o });

describe('ordersFilters', () => {
  it('derives the source of an order', () => {
    expect(sourceOf(ORDERS[0])).toBe('APP');
    expect(sourceOf(ORDERS[1])).toBe('WHATSAPP');
    expect(sourceOf(ORDERS[2])).toBe('MANUAL');
  });

  it('treats only a not-yet-acted-on storefront order as New', () => {
    expect(isNewOrder(ORDERS[0])).toBe(true);  // storefront + pending
    expect(isNewOrder(ORDERS[3])).toBe(false); // pending but manual
    expect(isNewOrder(ORDERS[1])).toBe(false); // storefront but confirmed
  });

  it('an empty filter matches everything', () => {
    expect(ORDERS.every((o) => matchesFilters(o, EMPTY_FILTERS))).toBe(true);
    expect(activeFilterCount(EMPTY_FILTERS)).toBe(0);
    expect(hasAnyFilter(EMPTY_FILTERS)).toBe(false);
  });

  it('combines groups with AND and options with OR', () => {
    // Status NEW or COMPLETED, AND payment PAID.
    const filters = f({ statuses: ['NEW', 'COMPLETED'], payments: ['PAID'] });
    const matched = ORDERS.filter((o) => matchesFilters(o, filters)).map((o) => o.id);
    expect(matched).toEqual([3]); // order 1 is NEW but unpaid; order 3 is COMPLETED + paid
  });

  it('filters by WhatsApp source', () => {
    const matched = ORDERS.filter((o) => matchesFilters(o, f({ sources: ['WHATSAPP'] }))).map((o) => o.id);
    expect(matched).toEqual([2]);
  });

  it('filters by type and payment', () => {
    expect(ORDERS.filter((o) => matchesFilters(o, f({ types: ['DELIVERY'] }))).map((o) => o.id)).toEqual([2, 4]);
    expect(ORDERS.filter((o) => matchesFilters(o, f({ payments: ['UNPAID'] }))).map((o) => o.id)).toEqual([1, 4]);
  });

  it('counts each option against the other active groups (facet counts)', () => {
    // With no other filters, counts are plain group counts.
    expect(countForStatus(ORDERS, EMPTY_FILTERS, 'PENDING')).toBe(2);
    expect(countForStatus(ORDERS, EMPTY_FILTERS, 'NEW')).toBe(1);
    expect(countForPayment(ORDERS, EMPTY_FILTERS, 'PAID')).toBe(2);
    expect(countForType(ORDERS, EMPTY_FILTERS, 'DELIVERY')).toBe(2);
    expect(countForSource(ORDERS, EMPTY_FILTERS, 'MANUAL')).toBe(2);
    // Narrowing by payment PAID changes the status counts.
    const paid = f({ payments: ['PAID'] });
    expect(countForStatus(ORDERS, paid, 'CONFIRMED')).toBe(1);
    expect(countForStatus(ORDERS, paid, 'PENDING')).toBe(0);
  });

  it('counts active filters and toggles options', () => {
    const filters = f({ statuses: ['NEW'], types: ['PICKUP', 'DELIVERY'] });
    expect(activeFilterCount(filters)).toBe(3);
    expect(toggle(filters.statuses, 'NEW')).toEqual([]);          // removes
    expect(toggle(filters.statuses, 'PENDING')).toEqual(['NEW', 'PENDING']); // adds
  });

  it('lists active filters as removable chips', () => {
    const chips = filterChips(f({ statuses: ['NEW'], payments: ['PAID'], sources: ['WHATSAPP'] }));
    expect(chips.map((c) => c.label)).toEqual(['New', 'Paid', 'WhatsApp']);
    expect(chips[0]).toMatchObject({ group: 'statuses', value: 'NEW' });
  });
});
