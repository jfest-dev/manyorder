// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, cleanup, fireEvent } from '@testing-library/react';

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
import type { PublicStoreResponse } from '../../lib/api';
import type { CartLine } from './storefrontTypes';

// A store that allows both app checkout (Place order) and delivery, so the address
// field and both action buttons are present.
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

function renderCheckout() {
  return render(<CheckoutView store={STORE} items={ITEMS} onBack={() => {}} onPlaced={() => {}} offers={[]} />);
}

// jsdom normalizes the hex colour to its rgb form.
const RED_OUTLINE = '1px solid rgb(220, 38, 38)';
const nameInput = () => screen.getByPlaceholderText('Your name') as HTMLInputElement;
const phoneInput = () => screen.getByPlaceholderText('8123 4567') as HTMLInputElement;
const addressInput = () => screen.getByPlaceholderText('Unit, street, postal code') as HTMLTextAreaElement;
const placeOrder = () => screen.getByText(/Place order/i);
const orderWhatsapp = () => screen.getByText(/Order on WhatsApp/i);
const chooseDelivery = () => fireEvent.click(screen.getByText('Delivery'));

beforeEach(() => {
  cleanup();
  checkout.mockReset().mockResolvedValue({ orders: [], primary: { orderNumber: 1 } });
  precheck.mockReset().mockResolvedValue({ ok: true, reasons: [], total: 12, currency: 'SGD' });
  sessionStorage.clear();
});
afterEach(() => { vi.restoreAllMocks(); });

describe('Checkout: per-field validation errors', () => {
  it('shows no errors before the first submit attempt', () => {
    renderCheckout();
    expect(screen.queryByText('Please enter your name.')).toBeNull();
    expect(screen.queryByText('Please enter a valid phone number.')).toBeNull();
    expect(nameInput().style.border).not.toBe(RED_OUTLINE);
  });

  it('marks each empty required field with a message and a red outline on Place order', () => {
    renderCheckout();
    chooseDelivery();
    fireEvent.click(placeOrder());

    expect(screen.getByText('Please enter your name.')).toBeTruthy();
    expect(screen.getByText('Please enter a valid phone number.')).toBeTruthy();
    expect(screen.getByText('Please enter a delivery address.')).toBeTruthy();

    expect(nameInput().style.border).toBe(RED_OUTLINE);
    expect(phoneInput().style.border).toBe(RED_OUTLINE);
    expect(addressInput().style.border).toBe(RED_OUTLINE);
    expect(checkout).not.toHaveBeenCalled();
  });

  it('sets aria-invalid and aria-describedby that points at the field message', () => {
    renderCheckout();
    fireEvent.click(placeOrder());
    const name = nameInput();
    expect(name.getAttribute('aria-invalid')).toBe('true');
    const descId = name.getAttribute('aria-describedby');
    expect(descId).toBe('co-name-err');
    expect(document.getElementById(descId!)?.textContent).toBe('Please enter your name.');
  });

  it('focuses the first invalid field (name before phone before address)', () => {
    renderCheckout();
    chooseDelivery();
    fireEvent.click(placeOrder());
    expect(document.activeElement).toBe(nameInput());

    // With a name, the first invalid field is the phone.
    fireEvent.change(nameInput(), { target: { value: 'Mei' } });
    fireEvent.click(placeOrder());
    expect(document.activeElement).toBe(phoneInput());

    // With name and phone, the first invalid field is the delivery address.
    fireEvent.change(phoneInput(), { target: { value: '91234567' } });
    fireEvent.click(placeOrder());
    expect(document.activeElement).toBe(addressInput());
  });

  it('clears a field error as soon as that field is edited', () => {
    renderCheckout();
    fireEvent.click(placeOrder());
    expect(screen.getByText('Please enter your name.')).toBeTruthy();
    expect(nameInput().style.border).toBe(RED_OUTLINE);

    fireEvent.change(nameInput(), { target: { value: 'M' } });
    expect(screen.queryByText('Please enter your name.')).toBeNull();
    expect(nameInput().style.border).not.toBe(RED_OUTLINE);
    // The untouched phone error stays.
    expect(screen.getByText('Please enter a valid phone number.')).toBeTruthy();
  });

  it('runs the same validation for Order on WhatsApp', () => {
    const openSpy = vi.spyOn(window, 'open').mockReturnValue({} as Window);
    renderCheckout();
    chooseDelivery();
    fireEvent.click(orderWhatsapp());

    expect(openSpy).not.toHaveBeenCalled();
    expect(screen.getByText('Please enter your name.')).toBeTruthy();
    expect(screen.getByText('Please enter a delivery address.')).toBeTruthy();
    expect(addressInput().style.border).toBe(RED_OUTLINE);
  });

  it('lets a valid order through with no field errors', async () => {
    renderCheckout();
    chooseDelivery();
    fireEvent.change(nameInput(), { target: { value: 'Mei' } });
    fireEvent.change(phoneInput(), { target: { value: '91234567' } });
    fireEvent.change(addressInput(), { target: { value: '1 Main St' } });
    fireEvent.click(placeOrder());

    expect(screen.queryByText('Please enter your name.')).toBeNull();
    expect(screen.queryByText('Please enter a delivery address.')).toBeNull();
    expect(checkout).toHaveBeenCalledTimes(1);
  });
});
