// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { CheckoutView } from './CheckoutView';
import { storefrontApi, type PublicStoreResponse } from '../../lib/api';
import type { CartLine } from './storefrontTypes';

function store(overrides: Partial<PublicStoreResponse> = {}): PublicStoreResponse {
  return {
    id: 7, name: 'Kiri Brew', slug: 'kiri', storeDescription: null, address: null, operatingHours: null,
    currency: 'SGD', themeColor: null, logoUrl: null, phoneNumber: '+65 9123 4567', paymentInstruction: null,
    deliveryFee: null, deliveryFeeConfigured: false, freeDeliveryThreshold: null, deliveryToBeConfirmedMessage: null,
    fulfilmentMode: 'PICKUP_ONLY', itemNotesEnabled: false, totalItemsSold: 0,
    checkoutMode: 'APP_ONLY', appCheckoutEnabled: true, whatsappCheckoutEnabled: false,
    ...overrides,
  } as unknown as PublicStoreResponse;
}

function saleProduct(overrides: Record<string, unknown> = {}) {
  return {
    id: 1, merchantId: 7, name: 'Latte', description: null, price: 10, salePrice: 7, saleStartsAt: null,
    saleEndsAt: null, onSale: true, effectivePrice: 7, isActive: true, categoryId: null, categoryName: null,
    categoryDisplayOrder: null, stock: 10, sku: null, photoUrl: null, preOrder: false, preOrderReadyDate: null,
    preOrderReadyTimeStart: null, preOrderReadyTimeEnd: null, preOrderNote: null, modifierGroups: [], unitsSold: 0,
    createdAt: '2026-01-01T00:00:00', ...overrides,
  } as any;
}

// A sale line: sale unit 7 (was 10), qty 2, so it saves (10 - 7) * 2 = 6.
const saleLine: CartLine = {
  signature: 'sig-sale', product: saleProduct(), quantity: 2, modifierOptionIds: [], selectedOptions: [],
  unitPrice: 7, lineSubtotal: 14, originalUnitPrice: 10, lineSaving: 6,
} as unknown as CartLine;

// A plain line with no sale: original equals the price, nothing saved.
const plainLine: CartLine = {
  signature: 'sig-plain', product: saleProduct({ id: 2, price: 6, salePrice: null, onSale: false, effectivePrice: 6 }),
  quantity: 2, modifierOptionIds: [], selectedOptions: [],
  unitPrice: 6, lineSubtotal: 12, originalUnitPrice: 6, lineSaving: 0,
} as unknown as CartLine;

// A pre-order line (forces the split preview when paired with a ready line).
const preorderLine: CartLine = {
  signature: 'sig-pre', product: saleProduct({ id: 3, name: 'Cake', price: 5, salePrice: null, onSale: false, effectivePrice: 5, preOrder: true }),
  quantity: 1, modifierOptionIds: [], selectedOptions: [],
  unitPrice: 5, lineSubtotal: 5, originalUnitPrice: 5, lineSaving: 0,
} as unknown as CartLine;

function renderCheckout(props: Partial<Parameters<typeof CheckoutView>[0]> = {}) {
  render(<CheckoutView store={store()} items={[saleLine]} onBack={() => {}} onPlaced={() => {}} offers={[]} {...props} />);
}

beforeEach(() => { cleanup(); sessionStorage.clear(); });
afterEach(() => { vi.restoreAllMocks(); });

describe('CheckoutView savings', () => {
  it('shows a standalone You save line that equals the product sale savings when no code is applied', () => {
    renderCheckout();
    expect(screen.getByText('You save S$6.00 on this order')).toBeTruthy();
  });

  it('shows no You save line when nothing is on sale and no code is applied', () => {
    renderCheckout({ items: [plainLine] });
    expect(screen.queryByText(/You save/)).toBeNull();
  });

  it('shows the struck original beside the sale line total in the split preview', () => {
    renderCheckout({ items: [saleLine, preorderLine] });
    const struck = screen.getByText('S$20.00'); // original 10 * qty 2
    expect(struck.style.textDecoration).toContain('line-through');
    expect(screen.getByText('S$14.00')).toBeTruthy(); // the sale line total
  });

  it('adds the applied code amount to the sale savings in the You save row', async () => {
    const user = userEvent.setup();
    vi.spyOn(storefrontApi, 'evaluateDiscount').mockResolvedValue({
      status: 'APPLIED', code: 'SAVE', discountAmount: 2, deliveryDiscount: 0, freeDelivery: false, reasons: [],
    } as any);
    renderCheckout();
    await user.type(screen.getByPlaceholderText('Enter code'), 'SAVE');
    await user.click(screen.getByRole('button', { name: 'Apply' }));
    // 6 (sale) + 2 (code) = 8.
    expect(await screen.findByText('You save S$8.00 on this order')).toBeTruthy();
  });

  it('excludes the delivery discount from You save while the delivery fee is still to be confirmed', async () => {
    const user = userEvent.setup();
    vi.spyOn(storefrontApi, 'evaluateDiscount').mockResolvedValue({
      status: 'APPLIED', code: 'SHIP', discountAmount: 0, deliveryDiscount: 3, freeDelivery: false, reasons: [],
    } as any);
    renderCheckout({ store: store({ fulfilmentMode: 'DELIVERY_ONLY', deliveryFeeConfigured: false }) });
    await user.type(screen.getByPlaceholderText('Enter code'), 'SHIP');
    await user.click(screen.getByRole('button', { name: 'Apply' }));
    // Delivery discount is shown as its own line but left out of You save,
    // which stays at the 6 of product sale savings (not 9).
    expect(await screen.findByText('Delivery discount (SHIP)')).toBeTruthy();
    expect(screen.getByText('You save S$6.00 on this order')).toBeTruthy();
    expect(screen.queryByText(/S\$9\.00/)).toBeNull();
  });
});

describe('CheckoutView total shows the struck original', () => {
  it('shows the original total struck beside the final total when a sale saves', () => {
    renderCheckout(); // [saleLine] pickup, no code: total 14, save 6, original 20.
    const struck = screen.getAllByText('S$20.00').filter((e) => e.style.textDecoration.includes('line-through'));
    expect(struck.length).toBeGreaterThan(0);
    expect(screen.getAllByText('S$14.00').length).toBeGreaterThan(0);
  });

  it('shows the original total struck when only a code saves', async () => {
    const user = userEvent.setup();
    vi.spyOn(storefrontApi, 'evaluateDiscount').mockResolvedValue({
      status: 'APPLIED', code: 'SAVE', discountAmount: 2, deliveryDiscount: 0, freeDelivery: false, reasons: [],
    } as any);
    renderCheckout({ items: [plainLine] }); // no sale: total 12 - 2 = 10, save 2, original 12.
    await user.type(screen.getByPlaceholderText('Enter code'), 'SAVE');
    await user.click(screen.getByRole('button', { name: 'Apply' }));
    await screen.findByText('You save S$2.00 on this order');
    const struck = screen.getAllByText('S$12.00').filter((e) => e.style.textDecoration.includes('line-through'));
    expect(struck.length).toBe(1); // only the total row is struck; the list and subtotal stay plain
    expect(screen.getAllByText('S$10.00').length).toBeGreaterThan(0);
  });

  it('bases the struck original on the estimated total and the saving, with delivery excluded while pending', async () => {
    const user = userEvent.setup();
    vi.spyOn(storefrontApi, 'evaluateDiscount').mockResolvedValue({
      status: 'APPLIED', code: 'SHIP', discountAmount: 0, deliveryDiscount: 3, freeDelivery: false, reasons: [],
    } as any);
    renderCheckout({ store: store({ fulfilmentMode: 'DELIVERY_ONLY', deliveryFeeConfigured: false }) });
    await user.type(screen.getByPlaceholderText('Enter code'), 'SHIP');
    await user.click(screen.getByRole('button', { name: 'Apply' }));
    // Estimated total 11, saving 6 (delivery 3 excluded while pending), so original is 17, not 20.
    const struck = await screen.findByText('S$17.00');
    expect(struck.style.textDecoration).toContain('line-through');
    expect(screen.getByText('Estimated total')).toBeTruthy();
    expect(screen.getAllByText('S$11.00').length).toBeGreaterThan(0);
  });

  it('shows no struck original on the total when nothing is saved', () => {
    renderCheckout({ items: [plainLine] }); // no sale, no code.
    const struck = screen.queryAllByText('S$12.00').filter((e) => e.style.textDecoration.includes('line-through'));
    expect(struck.length).toBe(0);
  });

  it('stacks the struck original after the final in the total right column', () => {
    renderCheckout({ items: [saleLine, plainLine] }); // not split; total 26, save 6, original 32
    const struck = screen.getByText('S$32.00');
    const col = struck.parentElement as HTMLElement;
    expect(col.firstElementChild?.textContent).toBe('S$26.00'); // final total on top
    expect(col.lastElementChild).toBe(struck); // struck original directly below
    expect(struck.style.textDecoration).toContain('line-through');
  });
});
