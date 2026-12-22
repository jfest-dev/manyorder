// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, cleanup, screen, waitFor, act } from '@testing-library/react';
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

// Capture the live-stream hook's options so the test can fire a store-changed signal
// (and a visibility-return reload) without a real network stream.
let streamOpts: { enabled: boolean; slug: string; onStoreChanged: () => void; onReopen: () => void } | null = null;
vi.mock('../../hooks/useStoreStream', () => ({
  useStoreStream: (opts: typeof streamOpts) => { streamOpts = opts; },
}));

import { StorefrontApp } from './StorefrontApp';

const baseStore = {
  id: 7, name: 'Kiri Brew', slug: 'kiri', storeDescription: null, address: null,
  operatingHours: null, currency: 'SGD', themeColor: null as string | null, logoUrl: null, phoneNumber: null,
  paymentInstruction: null, deliveryFee: null, deliveryFeeConfigured: false,
  freeDeliveryThreshold: null, deliveryToBeConfirmedMessage: null, fulfilmentMode: 'BOTH',
  itemNotesEnabled: false, totalItemsSold: 0,
};

const base = {
  id: 1, merchantId: 7, name: 'Latte', description: null, price: 6, salePrice: null,
  saleStartsAt: null, saleEndsAt: null, onSale: false, effectivePrice: 6, isActive: true,
  categoryId: null, categoryName: null, categoryDisplayOrder: null, stock: 10, sku: null,
  photoUrl: null, preOrder: false, preOrderReadyDate: null, preOrderReadyTimeStart: null,
  preOrderReadyTimeEnd: null, preOrderNote: null, unitsSold: 0,
  createdAt: '2026-01-01T00:00:00',
};
// The product offers a "Large" option; a seeded cart line chooses it.
const PRODUCT = { ...base, modifierGroups: [{ id: 10, name: 'Size', options: [{ id: 100, optionName: 'Large', priceDelta: 1 }] }] };
// The same product after the merchant removed that option: healCart must drop it.
const PRODUCT_NO_OPTION = { ...base, modifierGroups: [{ id: 10, name: 'Size', options: [] }] };

const NOTICE = 'Some items in your cart were updated.';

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
  streamOpts = null;
  getStore.mockReset().mockResolvedValue(baseStore);
  getProducts.mockReset().mockResolvedValue([PRODUCT]);
  getOffers.mockReset().mockResolvedValue([]);
});

describe('StorefrontApp live reload', () => {
  it('quietly refetches store and products on a store-changed signal', async () => {
    renderShop();
    await waitFor(() => expect(screen.getByText('Latte')).toBeTruthy());
    expect(getProducts).toHaveBeenCalledTimes(1);

    await act(async () => { streamOpts!.onStoreChanged(); });
    await waitFor(() => expect(getProducts).toHaveBeenCalledTimes(2));
    // Quiet: the shop stays on screen, no "loading" skeleton swap.
    expect(screen.getByText('Latte')).toBeTruthy();
  });

  it('reloads once on visibility return', async () => {
    renderShop();
    await waitFor(() => expect(screen.getByText('Latte')).toBeTruthy());
    await act(async () => { streamOpts!.onReopen(); });
    await waitFor(() => expect(getProducts).toHaveBeenCalledTimes(2));
  });

  it('collapses a burst of signals into one trailing reload (never parallel)', async () => {
    // Make getStore resolve on demand so a reload can be held in flight.
    const resolvers: Array<() => void> = [];
    getStore.mockReset().mockImplementation(
      () => new Promise((res) => { resolvers.push(() => res(baseStore)); }),
    );

    renderShop();
    await act(async () => { resolvers.shift()!(); });              // finish the initial load
    await waitFor(() => expect(screen.getByText('Latte')).toBeTruthy());
    expect(getStore).toHaveBeenCalledTimes(1);

    // Three signals while the first reload is still in flight: the extra two collapse
    // into a single trailing run, so getStore is hit twice more, not four times.
    act(() => { streamOpts!.onStoreChanged(); streamOpts!.onStoreChanged(); streamOpts!.onStoreChanged(); });
    await waitFor(() => expect(getStore).toHaveBeenCalledTimes(2)); // reload #1 in flight
    await act(async () => { resolvers.shift()!(); });              // reload #1 done -> trailing starts
    await waitFor(() => expect(getStore).toHaveBeenCalledTimes(3)); // trailing reload
    await act(async () => { resolvers.shift()!(); });              // trailing done -> nothing queued
    expect(getStore).toHaveBeenCalledTimes(3);
  });

  it('shows one calm notice when a reload heals the cart (a chosen option is gone)', async () => {
    localStorage.setItem('manyorder_cart_7', JSON.stringify([{ productId: 1, quantity: 2, modifierOptionIds: [100] }]));
    renderShop();
    await waitFor(() => expect(screen.getByText('Latte')).toBeTruthy());
    await act(async () => {}); // let the cart hydrate from storage before the signal
    expect(screen.queryByText(NOTICE)).toBeNull();

    getProducts.mockResolvedValue([PRODUCT_NO_OPTION]); // the Large option was removed
    await act(async () => { streamOpts!.onStoreChanged(); });
    await waitFor(() => expect(screen.getByText(NOTICE)).toBeTruthy(), { timeout: 4000 });
  });

  it('shows no notice when the reload leaves the cart unchanged', async () => {
    localStorage.setItem('manyorder_cart_7', JSON.stringify([{ productId: 1, quantity: 2, modifierOptionIds: [100] }]));
    renderShop();
    await waitFor(() => expect(screen.getByText('Latte')).toBeTruthy());
    await act(async () => {}); // let the cart hydrate from storage before the signal

    await act(async () => { streamOpts!.onStoreChanged(); }); // same products come back
    await waitFor(() => expect(getProducts).toHaveBeenCalledTimes(2));
    expect(screen.queryByText(NOTICE)).toBeNull();
  });
});
