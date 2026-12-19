// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, cleanup, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';

const getStore = vi.fn();
const getProducts = vi.fn();
const getOffers = vi.fn();
const trackOrder = vi.fn();

vi.mock('../../lib/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../lib/api')>();
  return {
    ...actual,
    storefrontApi: {
      ...actual.storefrontApi,
      getStore: (slug: string) => getStore(slug),
      getProducts: () => getProducts(),
      getOffers: () => getOffers(),
      trackOrder: (t: string) => trackOrder(t),
    },
  };
});

import { StorefrontApp } from './StorefrontApp';

const baseStore = {
  id: 7, name: 'Kiri Brew', slug: 'kiri', storeDescription: null, address: null,
  operatingHours: null, currency: 'SGD', themeColor: null as string | null, logoUrl: null, phoneNumber: null,
  paymentInstruction: null, deliveryFee: null, deliveryFeeConfigured: false,
  freeDeliveryThreshold: null, deliveryToBeConfirmedMessage: null, fulfilmentMode: 'BOTH',
  itemNotesEnabled: false, totalItemsSold: 0,
};

const PRODUCT = {
  id: 1, merchantId: 7, name: 'Latte', description: null, price: 6, salePrice: null,
  saleStartsAt: null, saleEndsAt: null, onSale: false, effectivePrice: 6, isActive: true,
  categoryId: null, categoryName: null, categoryDisplayOrder: null, stock: 10, sku: null,
  photoUrl: null, preOrder: false, preOrderReadyDate: null, preOrderReadyTimeStart: null,
  preOrderReadyTimeEnd: null, preOrderNote: null, modifierGroups: [], unitsSold: 0,
  createdAt: '2026-01-01T00:00:00',
};

const KEY = 'mo_orders_kiri';
const LEGACY = 'mo_last_order_kiri';
const DAY = 24 * 60 * 60 * 1000;

// A tracking result with one order per status (a split checkout when more than one).
function tracking(statuses: string[], orderType = 'PICKUP') {
  return {
    storeName: 'Kiri Brew', currency: 'SGD', storePhone: null, orderType, notes: null,
    orderNumbers: statuses.map((_, i) => 100 + i), subtotal: 0, deliveryFee: 0,
    deliveryFeePending: false, discount: 0, total: 0,
    orders: statuses.map((status, i) => ({
      orderNumber: 100 + i, kind: 'STANDARD', status,
      items: [{ name: 'Latte', quantity: 1, unitPrice: 1, lineSubtotal: 1, modifiers: [], notes: null }],
    })),
  };
}

function renderShop() {
  return render(
    <MemoryRouter initialEntries={['/kiri']}>
      <Routes><Route path="/:slug/*" element={<StorefrontApp />} /></Routes>
    </MemoryRouter>,
  );
}

beforeEach(() => {
  cleanup();
  localStorage.clear();
  getStore.mockReset().mockResolvedValue(baseStore);
  getProducts.mockReset().mockResolvedValue([PRODUCT]);
  getOffers.mockReset().mockResolvedValue([]);
  // Default: the one strip order is still in progress, so the strip shows.
  trackOrder.mockReset().mockResolvedValue(tracking(['PREPARING']));
});

describe('shop strip on the home page', () => {
  it('shows the strip card for an unfinished order saved within 7 days', async () => {
    localStorage.setItem(KEY, JSON.stringify([{ token: 'tok1', orderNumbers: [128], savedAt: Date.now() - 2 * DAY }]));
    renderShop();
    await screen.findByText('Latte');
    expect(await screen.findByText('Your order #128')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Track order' })).toBeTruthy();
  });

  it('migrates the old single-order key and shows the strip', async () => {
    localStorage.setItem(LEGACY, JSON.stringify({ token: 'legacy', orderNumbers: [99], savedAt: Date.now() - 1 * DAY }));
    renderShop();
    await screen.findByText('Latte');
    expect(await screen.findByText('Your order #99')).toBeTruthy();
    expect(localStorage.getItem(LEGACY)).toBeNull(); // migrated away
  });

  it('shows no strip for an order older than 7 days, and checks no status', async () => {
    localStorage.setItem(KEY, JSON.stringify([{ token: 'old', orderNumbers: [1], savedAt: Date.now() - 8 * DAY }]));
    renderShop();
    await screen.findByText('Latte');
    expect(screen.queryByText(/Your order/)).toBeNull();
    expect(trackOrder).not.toHaveBeenCalled();
  });

  it('hides a finished order from the strip and records finishedAt', async () => {
    localStorage.setItem(KEY, JSON.stringify([{ token: 'tok1', orderNumbers: [128], savedAt: Date.now() - 1 * DAY }]));
    trackOrder.mockResolvedValue(tracking(['DELIVERED'], 'DELIVERY'));
    renderShop();
    await screen.findByText('Latte');
    await waitFor(() => expect(trackOrder).toHaveBeenCalledWith('tok1'));
    expect(screen.queryByText('Your order #128')).toBeNull();
    await waitFor(() => {
      const stored = JSON.parse(localStorage.getItem(KEY) ?? '[]');
      expect(typeof stored[0].finishedAt).toBe('number');
    });
  });

  it('keeps the strip when the status check fails (status unknown)', async () => {
    localStorage.setItem(KEY, JSON.stringify([{ token: 'tok1', orderNumbers: [128], savedAt: Date.now() - 1 * DAY }]));
    trackOrder.mockRejectedValue(new Error('offline'));
    renderShop();
    await screen.findByText('Latte');
    expect(await screen.findByText('Your order #128')).toBeTruthy();
  });

  it('shows the strip for a split checkout while any order is unfinished', async () => {
    localStorage.setItem(KEY, JSON.stringify([{ token: 'tok1', orderNumbers: [128, 129], savedAt: Date.now() - 1 * DAY }]));
    trackOrder.mockResolvedValue(tracking(['DELIVERED', 'PREPARING']));
    renderShop();
    await screen.findByText('Latte');
    expect(await screen.findByText('Your orders #128, #129')).toBeTruthy();
  });

  it('hides the strip for a split checkout only when every order is finished', async () => {
    localStorage.setItem(KEY, JSON.stringify([{ token: 'tok1', orderNumbers: [128, 129], savedAt: Date.now() - 1 * DAY }]));
    trackOrder.mockResolvedValue(tracking(['DELIVERED', 'COMPLETED']));
    renderShop();
    await screen.findByText('Latte');
    await waitFor(() => expect(trackOrder).toHaveBeenCalledWith('tok1'));
    expect(screen.queryByText(/Your orders/)).toBeNull();
  });

  it('hides the strip after Hide but keeps the order remembered', async () => {
    localStorage.setItem(KEY, JSON.stringify([{ token: 'tok1', orderNumbers: [128], savedAt: Date.now() - 1 * DAY }]));
    renderShop();
    await screen.findByText('Latte');
    await screen.findByText('Your order #128');
    fireEvent.click(screen.getByRole('button', { name: 'Hide' }));
    expect(screen.queryByText('Your order #128')).toBeNull();
    // Still remembered (dismissed), not forgotten.
    const stored = JSON.parse(localStorage.getItem(KEY) ?? '[]');
    expect(stored[0].token).toBe('tok1');
    expect(stored[0].dismissed).toBe(true);
  });

  it('shows no strip when the store has no saved order', async () => {
    renderShop();
    await screen.findByText('Latte');
    expect(screen.queryByText(/Your order/)).toBeNull();
    expect(trackOrder).not.toHaveBeenCalled();
  });
});
