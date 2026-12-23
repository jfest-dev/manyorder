// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, cleanup, fireEvent, waitFor } from '@testing-library/react';

const checkout = vi.fn();
const precheck = vi.fn();

vi.mock('../../lib/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../lib/api')>();
  return {
    ...actual,
    storefrontApi: {
      ...actual.storefrontApi,
      checkout: (...a: unknown[]) => checkout(...a),
      whatsappRequestPrecheck: (...a: unknown[]) => precheck(...a),
      whatsappRequestBeacon: vi.fn(),
    },
  };
});

import { CheckoutView } from './CheckoutView';
import { ApiError, type PublicStoreResponse } from '../../lib/api';
import type { CartLine } from './storefrontTypes';

const STORE = {
  id: 7, name: 'Kiri Brew', slug: 'kiri', storeDescription: null, address: null, operatingHours: null,
  currency: 'SGD', themeColor: null, logoUrl: null, phoneNumber: '+65 9123 4567', paymentInstruction: null,
  deliveryFee: null, deliveryFeeConfigured: false, freeDeliveryThreshold: null, deliveryToBeConfirmedMessage: null,
  fulfilmentMode: 'PICKUP_AND_DELIVERY', itemNotesEnabled: false, totalItemsSold: 0,
  checkoutMode: 'APP_AND_WHATSAPP', appCheckoutEnabled: true, whatsappCheckoutEnabled: true,
} as unknown as PublicStoreResponse;

const PRODUCT = {
  id: 1, merchantId: 7, name: 'Latte', description: null, price: 6, salePrice: null, saleStartsAt: null,
  saleEndsAt: null, onSale: false, effectivePrice: 6, isActive: true, categoryId: null, categoryName: null,
  categoryDisplayOrder: null, stock: 10, sku: null, photoUrl: null, preOrder: false, preOrderReadyDate: null,
  preOrderReadyTimeStart: null, preOrderReadyTimeEnd: null, preOrderNote: null, modifierGroups: [], unitsSold: 0,
  createdAt: '2026-01-01T00:00:00',
} as any;

const ITEMS: CartLine[] = [
  { signature: 'sig1', product: PRODUCT, quantity: 2, modifierOptionIds: [], selectedOptions: [], unitPrice: 6, lineSubtotal: 12, originalUnitPrice: 6, lineSaving: 0 },
];

const nameInput = () => screen.getByPlaceholderText('Your name') as HTMLInputElement;
const phoneInput = () => screen.getByPlaceholderText('8123 4567') as HTMLInputElement;
const placeOrder = () => screen.getByText(/Place order/i);

beforeEach(() => {
  cleanup();
  checkout.mockReset();
  precheck.mockReset().mockResolvedValue({ ok: true, reasons: [], total: 12, currency: 'SGD' });
  sessionStorage.clear();
});
afterEach(() => { vi.restoreAllMocks(); });

describe('Checkout: a product goes unavailable at submit', () => {
  it('shows the server message, asks the parent to re-heal, and keeps the typed fields', async () => {
    const onStaleCart = vi.fn();
    const onPlaced = vi.fn();
    checkout.mockRejectedValue(new ApiError(409, 'Latte is no longer available.', 'PRODUCT_UNAVAILABLE'));

    render(<CheckoutView store={STORE} items={ITEMS} onBack={() => {}} onPlaced={onPlaced} offers={[]} onStaleCart={onStaleCart} />);
    fireEvent.change(nameInput(), { target: { value: 'Ada' } });
    fireEvent.change(phoneInput(), { target: { value: '8123 4567' } });
    fireEvent.click(placeOrder());

    await waitFor(() => expect(screen.getByText('Latte is no longer available.')).toBeTruthy());
    expect(onStaleCart).toHaveBeenCalledTimes(1); // parent quietly reloads + re-heals
    expect(onPlaced).not.toHaveBeenCalled();       // the customer stays on checkout
    expect(nameInput().value).toBe('Ada');         // typed fields are untouched
    expect(phoneInput().value).toBe('8123 4567');
  });

  it('does not re-heal for an ordinary checkout error', async () => {
    const onStaleCart = vi.fn();
    checkout.mockRejectedValue(new ApiError(400, 'That code no longer applies.'));

    render(<CheckoutView store={STORE} items={ITEMS} onBack={() => {}} onPlaced={() => {}} offers={[]} onStaleCart={onStaleCart} />);
    fireEvent.change(nameInput(), { target: { value: 'Ada' } });
    fireEvent.change(phoneInput(), { target: { value: '8123 4567' } });
    fireEvent.click(placeOrder());

    await waitFor(() => expect(screen.getByText('That code no longer applies.')).toBeTruthy());
    expect(onStaleCart).not.toHaveBeenCalled();
  });
});
