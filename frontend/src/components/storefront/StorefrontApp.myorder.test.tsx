// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, cleanup, screen, fireEvent } from '@testing-library/react';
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
  trackOrder.mockReset().mockReturnValue(new Promise(() => {})); // never resolves in these tests
});

describe('My order pill behaviour', () => {
  it('opens the check your order form when no order is saved', async () => {
    renderShop();
    await screen.findByText('Latte');
    fireEvent.click(screen.getByRole('button', { name: 'My order' }));
    expect(screen.getByRole('heading', { name: 'Check your order' })).toBeTruthy();
  });

  it('opens the My orders list when one order is saved', async () => {
    localStorage.setItem(KEY, JSON.stringify([{ token: 'a', orderNumbers: [25], savedAt: Date.now() }]));
    renderShop();
    await screen.findByText('Latte');
    fireEvent.click(screen.getByRole('button', { name: 'My order' }));
    expect(screen.getByRole('heading', { name: 'My orders' })).toBeTruthy();
    expect(screen.getByText('Order #25')).toBeTruthy();
  });

  it('opens the My orders list when several orders are saved', async () => {
    localStorage.setItem(KEY, JSON.stringify([
      { token: 'a', orderNumbers: [25], savedAt: Date.now() },
      { token: 'b', orderNumbers: [24], savedAt: Date.now() - 1000 },
    ]));
    renderShop();
    await screen.findByText('Latte');
    fireEvent.click(screen.getByRole('button', { name: 'My order' }));
    expect(screen.getByRole('heading', { name: 'My orders' })).toBeTruthy();
    expect(screen.getByText('Order #25')).toBeTruthy();
    expect(screen.getByText('Order #24')).toBeTruthy();
  });

  it('keeps a hidden order in the My orders list', async () => {
    localStorage.setItem(KEY, JSON.stringify([{ token: 'a', orderNumbers: [25], savedAt: Date.now(), dismissed: true }]));
    renderShop();
    await screen.findByText('Latte');
    // The strip is hidden for this order...
    expect(screen.queryByRole('button', { name: 'Track order' })).toBeNull();
    // ...but the pill still opens the list and the order is there.
    fireEvent.click(screen.getByRole('button', { name: 'My order' }));
    expect(screen.getByText('Order #25')).toBeTruthy();
  });

  it('no longer shows the old Find my order footer link', async () => {
    renderShop();
    await screen.findByText('Latte');
    expect(screen.queryByText(/Find my order/i)).toBeNull();
  });
});
