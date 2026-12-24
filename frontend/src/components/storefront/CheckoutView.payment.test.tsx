// @vitest-environment jsdom
import { describe, it, expect, beforeEach } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { CheckoutView } from './CheckoutView';
import type { PublicStoreResponse } from '../../lib/api';
import type { CartLine } from './storefrontTypes';

function store(overrides: Partial<PublicStoreResponse> = {}): PublicStoreResponse {
  return {
    id: 7, name: 'Kiri Brew', slug: 'kiri', storeDescription: null, address: null, operatingHours: null,
    currency: 'SGD', themeColor: null, logoUrl: null, phoneNumber: '+65 9123 4567', paymentInstruction: null,
    deliveryFee: null, deliveryFeeConfigured: false, freeDeliveryThreshold: null, deliveryToBeConfirmedMessage: null,
    fulfilmentMode: 'BOTH', itemNotesEnabled: false, totalItemsSold: 0,
    checkoutMode: 'APP_ONLY', appCheckoutEnabled: true, whatsappCheckoutEnabled: false,
    ...overrides,
  } as unknown as PublicStoreResponse;
}

const line: CartLine = {
  signature: 'p1', product: { id: 1, name: 'Latte', price: 6, preOrder: false } as any,
  quantity: 1, modifierOptionIds: [], selectedOptions: [],
  unitPrice: 6, lineSubtotal: 6, originalUnitPrice: 6, lineSaving: 0,
} as unknown as CartLine;

function renderCheckout(s: PublicStoreResponse) {
  render(<CheckoutView store={s} items={[line]} onBack={() => {}} onPlaced={() => {}} offers={[]} />);
}

const payBtn = (name: string) => screen.queryByRole('button', { name });

beforeEach(() => { cleanup(); sessionStorage.clear(); });

describe('CheckoutView payment options', () => {
  it('shows only the effective options for the selected fulfilment', () => {
    renderCheckout(store({ pickupPaymentOptions: ['Cash'], deliveryPaymentOptions: ['PayNow', 'Cash', 'Bank Transfer'] }));
    // Default fulfilment is pickup, which offers only Cash here.
    expect(payBtn('Cash')).toBeTruthy();
    expect(payBtn('PayNow')).toBeNull();
    expect(payBtn('Bank Transfer')).toBeNull();
  });

  it('falls back to the fixed list when the store response has no option lists', () => {
    renderCheckout(store()); // no pickup/delivery lists
    expect(payBtn('PayNow')).toBeTruthy();
    expect(payBtn('Cash')).toBeTruthy();
    expect(payBtn('Bank Transfer')).toBeTruthy();
  });

  it('moves off a method that is no longer offered after switching fulfilment', async () => {
    const user = userEvent.setup();
    renderCheckout(store({ pickupPaymentOptions: ['Cash'], deliveryPaymentOptions: ['PayNow', 'Cash', 'Bank Transfer'] }));

    // Switch to delivery, pick PayNow (only offered for delivery here).
    await user.click(screen.getByRole('button', { name: 'Delivery' }));
    await user.click(screen.getByRole('button', { name: 'PayNow' }));
    expect((payBtn('PayNow') as HTMLButtonElement).style.color).toBe('white'); // selected

    // Back to pickup: PayNow is not offered, so the selection moves to Cash.
    await user.click(screen.getByRole('button', { name: 'Pickup' }));
    expect(payBtn('PayNow')).toBeNull();
    expect((payBtn('Cash') as HTMLButtonElement).style.color).toBe('white'); // auto-selected
  });
});
