// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, cleanup, screen, waitFor, act, fireEvent } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';

const getStore = vi.fn();
const getProducts = vi.fn();
const getOffers = vi.fn();
const checkout = vi.fn();
const precheck = vi.fn();

vi.mock('../../lib/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../lib/api')>();
  return {
    ...actual,
    storefrontApi: {
      ...actual.storefrontApi,
      getStore: (slug: string) => getStore(slug),
      getProducts: () => getProducts(),
      getOffers: () => getOffers(),
      checkout: (...a: unknown[]) => checkout(...a),
      whatsappRequestPrecheck: (...a: unknown[]) => precheck(...a),
      whatsappRequestBeacon: vi.fn(),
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
import { ApiError } from '../../lib/api';

const baseStore = {
  id: 7, name: 'Kiri Brew', slug: 'kiri', storeDescription: null, address: null,
  operatingHours: null, currency: 'SGD', themeColor: null as string | null, logoUrl: null, phoneNumber: '+65 9123 4567',
  paymentInstruction: null, deliveryFee: null, deliveryFeeConfigured: false,
  freeDeliveryThreshold: null, deliveryToBeConfirmedMessage: null, fulfilmentMode: 'PICKUP_AND_DELIVERY',
  itemNotesEnabled: false, totalItemsSold: 0,
  checkoutMode: 'APP_AND_WHATSAPP', appCheckoutEnabled: true, whatsappCheckoutEnabled: true,
};

const base = {
  merchantId: 7, description: null, price: 6, salePrice: null,
  saleStartsAt: null, saleEndsAt: null, onSale: false, effectivePrice: 6, isActive: true,
  categoryId: null, categoryName: null, categoryDisplayOrder: null, stock: 10, sku: null,
  photoUrl: null, preOrder: false, preOrderReadyDate: null, preOrderReadyTimeStart: null,
  preOrderReadyTimeEnd: null, preOrderNote: null, unitsSold: 0,
  createdAt: '2026-01-01T00:00:00',
};
// A product that offers a "Large" option; a seeded cart line chooses it.
const PRODUCT = { ...base, id: 1, name: 'Latte', modifierGroups: [{ id: 10, name: 'Size', options: [{ id: 100, optionName: 'Large', priceDelta: 1 }] }] };
// The same product after the merchant removed that option: settling must drop it.
const PRODUCT_NO_OPTION = { ...base, id: 1, name: 'Latte', modifierGroups: [{ id: 10, name: 'Size', options: [] }] };
// A second, option-less product, so a reload can still return a non-empty list that
// no longer contains the first product (the realistic "deactivated one item" case).
const MOCHA = { ...base, id: 2, name: 'Mocha', modifierGroups: [] };

const NOTICE = 'Some items in your cart were updated.';
const seedCart = (items: Array<{ productId: number; quantity: number; modifierOptionIds: number[] }>) =>
  localStorage.setItem('manyorder_cart_7', JSON.stringify(items));

function renderAt(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes><Route path="/:slug/*" element={<StorefrontApp />} /></Routes>
    </MemoryRouter>,
  );
}
const renderShop = () => renderAt('/kiri');

beforeEach(() => {
  cleanup();
  localStorage.clear();
  streamOpts = null;
  getStore.mockReset().mockResolvedValue(baseStore);
  getProducts.mockReset().mockResolvedValue([PRODUCT]);
  getOffers.mockReset().mockResolvedValue([]);
  checkout.mockReset();
  precheck.mockReset().mockResolvedValue({ ok: true, reasons: [], total: 12, currency: 'SGD' });
  sessionStorage.clear();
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
    seedCart([{ productId: 1, quantity: 2, modifierOptionIds: [100] }]);
    renderShop();
    await waitFor(() => expect(screen.getByText('Latte')).toBeTruthy());
    await act(async () => {}); // let the cart hydrate from storage before the signal

    await act(async () => { streamOpts!.onStoreChanged(); }); // same products come back
    await waitFor(() => expect(getProducts).toHaveBeenCalledTimes(2));
    expect(screen.queryByText(NOTICE)).toBeNull();
  });

  it('prunes a no-longer-sold line on a signal reload and shows the notice', async () => {
    seedCart([{ productId: 2, quantity: 1, modifierOptionIds: [] }]); // a Mocha line
    getProducts.mockReset().mockResolvedValueOnce([PRODUCT, MOCHA]).mockResolvedValue([PRODUCT]);
    renderShop();
    await waitFor(() => expect(screen.getByText('Latte')).toBeTruthy());
    await act(async () => {}); // Mocha line valid on first load, so no notice yet
    expect(screen.queryByText(NOTICE)).toBeNull();

    await act(async () => { streamOpts!.onStoreChanged(); }); // Mocha deactivated
    await waitFor(() => expect(screen.getByText(NOTICE)).toBeTruthy(), { timeout: 4000 });
  });

  it('prunes a no-longer-sold line on visibility return and shows the notice', async () => {
    seedCart([{ productId: 2, quantity: 1, modifierOptionIds: [] }]);
    getProducts.mockReset().mockResolvedValueOnce([PRODUCT, MOCHA]).mockResolvedValue([PRODUCT]);
    renderShop();
    await waitFor(() => expect(screen.getByText('Latte')).toBeTruthy());
    await act(async () => {});
    expect(screen.queryByText(NOTICE)).toBeNull();

    await act(async () => { streamOpts!.onReopen(); });
    await waitFor(() => expect(screen.getByText(NOTICE)).toBeTruthy(), { timeout: 4000 });
  });

  it('prunes a stored line whose product is no longer sold on first load', async () => {
    seedCart([{ productId: 2, quantity: 1, modifierOptionIds: [] }]); // Mocha, not in the list
    getProducts.mockReset().mockResolvedValue([PRODUCT]);             // only Latte is sold now
    renderShop();
    await waitFor(() => expect(screen.getByText('Latte')).toBeTruthy());
    await waitFor(() => expect(screen.getByText(NOTICE)).toBeTruthy(), { timeout: 4000 });
  });

  it('does not prune or notify when the reload returns an empty product list', async () => {
    seedCart([{ productId: 1, quantity: 1, modifierOptionIds: [] }]);
    getProducts.mockReset().mockResolvedValueOnce([PRODUCT]).mockResolvedValue([]);
    renderShop();
    await waitFor(() => expect(screen.getByText('Latte')).toBeTruthy());
    await act(async () => {});
    await act(async () => { streamOpts!.onStoreChanged(); }); // suspect empty load: guarded
    await waitFor(() => expect(getProducts).toHaveBeenCalledTimes(2));
    expect(screen.queryByText(NOTICE)).toBeNull();
  });

  it('does not prune or notify when the reload fails', async () => {
    seedCart([{ productId: 1, quantity: 1, modifierOptionIds: [] }]);
    getProducts.mockReset().mockResolvedValueOnce([PRODUCT]).mockRejectedValue(new Error('network'));
    renderShop();
    await waitFor(() => expect(screen.getByText('Latte')).toBeTruthy());
    await act(async () => {});
    await act(async () => { streamOpts!.onStoreChanged(); }); // products request errors
    await waitFor(() => expect(getProducts).toHaveBeenCalledTimes(2));
    expect(screen.queryByText(NOTICE)).toBeNull();
    expect(screen.getByText('Latte')).toBeTruthy(); // the last good products stay
  });

  it('shows a single notice when a reload both heals and prunes', async () => {
    seedCart([
      { productId: 1, quantity: 1, modifierOptionIds: [100] }, // its option will go
      { productId: 2, quantity: 1, modifierOptionIds: [] },    // its product will go
    ]);
    getProducts.mockReset().mockResolvedValueOnce([PRODUCT, MOCHA]).mockResolvedValue([PRODUCT_NO_OPTION]);
    renderShop();
    await waitFor(() => expect(screen.getByText('Latte')).toBeTruthy());
    await act(async () => {});
    await act(async () => { streamOpts!.onStoreChanged(); });
    await waitFor(() => expect(screen.getByText(NOTICE)).toBeTruthy(), { timeout: 4000 });
    expect(screen.getAllByText(NOTICE)).toHaveLength(1);
  });

  it('prunes the unavailable line and keeps the server message on a PRODUCT_UNAVAILABLE checkout', async () => {
    seedCart([
      { productId: 1, quantity: 1, modifierOptionIds: [] }, // this one goes unavailable
      { productId: 2, quantity: 1, modifierOptionIds: [] }, // this one stays
    ]);
    getProducts.mockReset().mockResolvedValueOnce([PRODUCT, MOCHA]).mockResolvedValue([MOCHA]); // Latte deactivated
    checkout.mockRejectedValue(new ApiError(409, 'Latte is no longer available.', 'PRODUCT_UNAVAILABLE'));

    renderShop();
    await waitFor(() => expect(screen.getByText('Latte')).toBeTruthy());
    await act(async () => {}); // cart hydrates with both lines

    // Walk the real path to checkout so the empty-cart guard never redirects.
    fireEvent.click(screen.getByText(/View cart/i));
    await waitFor(() => expect(screen.getByText('Checkout')).toBeTruthy());
    fireEvent.click(screen.getByText('Checkout'));
    await waitFor(() => expect(screen.getByText(/Place order/i)).toBeTruthy());
    fireEvent.change(screen.getByPlaceholderText('Your name'), { target: { value: 'Ada' } });
    fireEvent.change(screen.getByPlaceholderText('8123 4567'), { target: { value: '8123 4567' } });
    fireEvent.click(screen.getByText(/Place order/i));

    await waitFor(() => expect(screen.getByText('Latte is no longer available.')).toBeTruthy());
    await waitFor(() => expect(screen.getByText(NOTICE)).toBeTruthy(), { timeout: 4000 });
    // Still on checkout (Mocha remained), with the server message kept.
    expect(screen.getByText(/Place order/i)).toBeTruthy();
    expect(screen.getByText('Latte is no longer available.')).toBeTruthy();
  });
});
