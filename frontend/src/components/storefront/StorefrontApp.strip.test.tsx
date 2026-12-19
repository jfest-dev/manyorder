// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, cleanup, screen } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';

const getStore = vi.fn();
const getProducts = vi.fn();
const getOffers = vi.fn();

vi.mock('../../lib/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../lib/api')>();
  return {
    ...actual,
    storefrontApi: {
      ...actual.storefrontApi,
      getStore: (slug: string) => getStore(slug),
      getProducts: () => getProducts(),
      getOffers: () => getOffers(),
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

const KEY = 'mo_last_order_kiri';
const DAY = 24 * 60 * 60 * 1000;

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
});

describe('shop strip on the home page', () => {
  it('shows the strip for an order saved within 7 days', async () => {
    localStorage.setItem(KEY, JSON.stringify({ token: 'tok1', orderNumbers: [128], savedAt: Date.now() - 2 * DAY }));
    renderShop();
    await screen.findByText('Latte');
    expect(screen.getByText('Track your order #128')).toBeTruthy();
  });

  it('hides the strip and deletes an order older than 7 days when the shop loads', async () => {
    localStorage.setItem(KEY, JSON.stringify({ token: 'old', orderNumbers: [1], savedAt: Date.now() - 8 * DAY }));
    renderShop();
    await screen.findByText('Latte');
    expect(screen.queryByText(/Track your order/)).toBeNull();
    expect(localStorage.getItem(KEY)).toBeNull();
  });

  it('shows no strip when the store has no saved order', async () => {
    renderShop();
    await screen.findByText('Latte');
    expect(screen.queryByText(/Track your order/)).toBeNull();
  });
});
