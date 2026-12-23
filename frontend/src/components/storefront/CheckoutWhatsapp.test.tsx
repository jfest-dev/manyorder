// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, cleanup, fireEvent } from '@testing-library/react';

const precheck = vi.fn();
const beacon = vi.fn();

vi.mock('../../lib/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../lib/api')>();
  return {
    ...actual,
    storefrontApi: {
      ...actual.storefrontApi,
      whatsappRequestPrecheck: (...a: unknown[]) => precheck(...a),
      whatsappRequestBeacon: (...a: unknown[]) => beacon(...a),
    },
  };
});

import { CheckoutView } from './CheckoutView';
import type { PublicStoreResponse } from '../../lib/api';
import type { CartLine } from './storefrontTypes';

const STORE = {
  id: 7, name: 'Kiri Brew', slug: 'kiri', storeDescription: null, address: null, operatingHours: null,
  currency: 'SGD', themeColor: null, logoUrl: null, phoneNumber: '+65 9123 4567', paymentInstruction: null,
  deliveryFee: null, deliveryFeeConfigured: false, freeDeliveryThreshold: null, deliveryToBeConfirmedMessage: null,
  fulfilmentMode: 'PICKUP_ONLY', itemNotesEnabled: false, totalItemsSold: 0,
  checkoutMode: 'WHATSAPP_ONLY', appCheckoutEnabled: false, whatsappCheckoutEnabled: true,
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

function fillContact() {
  fireEvent.change(screen.getByPlaceholderText('Your name'), { target: { value: 'Mei' } });
  fireEvent.change(screen.getByPlaceholderText('8123 4567'), { target: { value: '91234567' } });
}

beforeEach(() => {
  cleanup();
  precheck.mockReset().mockResolvedValue({ ok: true, reasons: [], total: 12, currency: 'SGD' });
  beacon.mockReset();
});
afterEach(() => { vi.restoreAllMocks(); });

describe('Checkout: Order on WhatsApp (synchronous, Safari-safe)', () => {
  it('opens wa.me synchronously within the click (no await before navigation) and fires the background save', () => {
    const openSpy = vi.spyOn(window, 'open').mockReturnValue({} as Window);
    renderCheckout();
    fillContact();

    // Click and assert window.open happened by the time the SYNCHRONOUS dispatch returns:
    // no await, no waitFor. If the handler awaited before opening, this would still be
    // unregistered here (and iOS Safari would block the popup).
    fireEvent.click(screen.getByText(/Order on WhatsApp/i));

    expect(openSpy).toHaveBeenCalledTimes(1);
    const url = openSpy.mock.calls[0][0] as string;
    expect(url.startsWith('https://wa.me/6591234567?text=')).toBe(true);
    const text = decodeURIComponent(url.split('text=')[1]);
    expect(text).toContain("Hi Kiri Brew! I'd like to order:");
    expect(text).toContain('2× Latte');
    expect(text).toContain('Total (estimate): S$12.00');
    expect(text).toMatch(/Ref [2-9A-HJ-NP-Z]{6}/);
    expect(text).not.toMatch(/Order #\d/);

    // The background save fired in the same handler, carrying the same ref code.
    expect(beacon).toHaveBeenCalledTimes(1);
    const [slug, payload] = beacon.mock.calls[0] as [string, any];
    expect(slug).toBe('kiri');
    expect(payload.refCode).toMatch(/^[2-9A-HJ-NP-Z]{6}$/);
    expect(payload.customerPhone).toBe('91234567');
    expect(payload.items).toEqual([{ productId: 1, quantity: 2, modifierOptionIds: undefined }]);
  });

  it('opens WhatsApp BEFORE firing the save, so a slow or failing save never blocks it', () => {
    const order: string[] = [];
    vi.spyOn(window, 'open').mockImplementation(() => { order.push('open'); return {} as Window; });
    beacon.mockImplementation(() => { order.push('save'); });
    renderCheckout();
    fillContact();
    fireEvent.click(screen.getByText(/Order on WhatsApp/i));
    // open first, then save, the save (keepalive/sendBeacon) can't delay the navigation.
    expect(order).toEqual(['open', 'save']);
  });

  it('falls back to same-tab navigation when the popup is blocked (window.open returns null)', () => {
    vi.spyOn(window, 'open').mockReturnValue(null);
    // jsdom location is not assignable by default; capture via a setter spy.
    const hrefs: string[] = [];
    const desc = Object.getOwnPropertyDescriptor(window, 'location');
    Object.defineProperty(window, 'location', {
      configurable: true,
      value: new Proxy({ href: '' }, { set: (t, p, v) => { if (p === 'href') hrefs.push(v as string); return true; } }),
    });
    try {
      renderCheckout();
      fillContact();
      fireEvent.click(screen.getByText(/Order on WhatsApp/i));
      expect(hrefs.length).toBe(1);
      expect(hrefs[0].startsWith('https://wa.me/6591234567')).toBe(true);
    } finally {
      if (desc) Object.defineProperty(window, 'location', desc);
    }
  });

  it('requires a name and phone before opening', () => {
    const openSpy = vi.spyOn(window, 'open').mockReturnValue({} as Window);
    renderCheckout();
    fireEvent.click(screen.getByText(/Order on WhatsApp/i));
    expect(openSpy).not.toHaveBeenCalled();
    expect(screen.getByText('Please enter your name.')).toBeTruthy();
  });

  it('shows the privacy helper line', () => {
    renderCheckout();
    expect(screen.getByText(/We open WhatsApp with your order\. The shop keeps these details to follow up\./)).toBeTruthy();
  });
});
