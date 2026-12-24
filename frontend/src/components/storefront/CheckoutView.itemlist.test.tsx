// @vitest-environment jsdom
import { describe, it, expect, beforeEach } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';

import { CheckoutView } from './CheckoutView';
import type { PublicStoreResponse } from '../../lib/api';
import type { CartLine } from './storefrontTypes';

function store(overrides: Partial<PublicStoreResponse> = {}): PublicStoreResponse {
  return {
    id: 7, name: 'Kiri Brew', slug: 'kiri', storeDescription: null, address: null, operatingHours: null,
    currency: 'SGD', themeColor: null, logoUrl: null, phoneNumber: '+65 9123 4567', paymentInstruction: null,
    deliveryFee: null, deliveryFeeConfigured: false, freeDeliveryThreshold: null, deliveryToBeConfirmedMessage: null,
    fulfilmentMode: 'PICKUP_ONLY', itemNotesEnabled: true, totalItemsSold: 0,
    checkoutMode: 'APP_ONLY', appCheckoutEnabled: true, whatsappCheckoutEnabled: false,
    ...overrides,
  } as unknown as PublicStoreResponse;
}

function product(overrides: Record<string, unknown> = {}) {
  return {
    id: 1, merchantId: 7, name: 'Latte', description: null, price: 6, salePrice: null, saleStartsAt: null,
    saleEndsAt: null, onSale: false, effectivePrice: 6, isActive: true, categoryId: null, categoryName: null,
    categoryDisplayOrder: null, stock: 10, sku: null, photoUrl: null, preOrder: false, preOrderReadyDate: null,
    preOrderReadyTimeStart: null, preOrderReadyTimeEnd: null, preOrderNote: null, modifierGroups: [], unitsSold: 0,
    createdAt: '2026-01-01T00:00:00', ...overrides,
  } as any;
}

const plainLine: CartLine = {
  signature: 'sig-plain', product: product(), quantity: 2, modifierOptionIds: [], selectedOptions: [],
  unitPrice: 6, lineSubtotal: 12, originalUnitPrice: 6, lineSaving: 0,
} as unknown as CartLine;

// Sale line: sale unit 7 (was 10), qty 2, saves 6; struck line total is 20, sale total 14.
const saleLine: CartLine = {
  signature: 'sig-sale', product: product({ id: 2, name: 'Mocha', price: 10, salePrice: 7, onSale: true, effectivePrice: 7 }),
  quantity: 2, modifierOptionIds: [], selectedOptions: [],
  unitPrice: 7, lineSubtotal: 14, originalUnitPrice: 10, lineSaving: 6,
} as unknown as CartLine;

const optionNoteLine: CartLine = {
  signature: 'sig-opt', product: product({ id: 3, name: 'Tea' }), quantity: 1, modifierOptionIds: [50],
  selectedOptions: [{ groupName: 'Size', optionName: 'Large', priceDelta: 1 }], notes: 'less ice',
  unitPrice: 7, lineSubtotal: 7, originalUnitPrice: 7, lineSaving: 0,
} as unknown as CartLine;

const preorderLine: CartLine = {
  signature: 'sig-pre', product: product({ id: 4, name: 'Cake', preOrder: true, effectivePrice: 5, price: 5 }),
  quantity: 1, modifierOptionIds: [], selectedOptions: [],
  unitPrice: 5, lineSubtotal: 5, originalUnitPrice: 5, lineSaving: 0,
} as unknown as CartLine;

function renderCheckout(items: CartLine[]) {
  render(<CheckoutView store={store()} items={items} onBack={() => {}} onPlaced={() => {}} offers={[]} />);
}

beforeEach(() => { cleanup(); sessionStorage.clear(); });

describe('CheckoutView item list', () => {
  it('lists the ordered lines with a Your order label, quantities, names and prices', () => {
    renderCheckout([plainLine]);
    expect(screen.getByText('Your order')).toBeTruthy();
    expect(screen.getByText(/2 × Latte/)).toBeTruthy();
    expect(screen.getAllByText('S$12.00').length).toBeGreaterThan(0); // line price and subtotal
  });

  it('shows the red sale price with the struck original on a sale line in the list', () => {
    renderCheckout([saleLine]);
    // S$20.00 (original 10 * qty 2) is struck in the list; the same figure is also the
    // struck original total now, so there can be more than one. Both are line-through.
    const struck = screen.getAllByText('S$20.00');
    expect(struck.length).toBeGreaterThan(0);
    expect(struck.every((e) => e.style.textDecoration.includes('line-through'))).toBe(true);
    expect(screen.getAllByText('S$14.00').length).toBeGreaterThan(0); // the sale line total
  });

  it('shows chosen options and the customer note in the list', () => {
    renderCheckout([optionNoteLine]);
    expect(screen.getByText(/Large/)).toBeTruthy();
    expect(screen.getByText(/less ice/)).toBeTruthy();
  });

  it('stacks the struck original after the price in the right column of a sale item line', () => {
    renderCheckout([saleLine, plainLine]); // both ready so not split; totals differ from the line
    const struck = screen.getByText('S$20.00'); // saleLine original 10 * qty 2, unique here
    const col = struck.parentElement as HTMLElement;
    expect(col.firstElementChild?.textContent).toBe('S$14.00'); // price paid on top
    expect(col.lastElementChild).toBe(struck); // struck original directly below
    expect(struck.style.textDecoration).toContain('line-through');
  });

  it('does not add a second list when the order is split', () => {
    renderCheckout([saleLine, preorderLine]); // one ready, one pre-order -> split
    expect(screen.queryByText('Your order')).toBeNull();
    expect(screen.getByText('Ready now')).toBeTruthy();
    expect(screen.getByText('Pre-order')).toBeTruthy();
    // The ready item name appears once, in its split card, not duplicated in a summary list.
    expect(screen.getAllByText(/Mocha/).length).toBe(1);
  });
});
