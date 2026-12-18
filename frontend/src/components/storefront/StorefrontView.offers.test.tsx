// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, cleanup, screen } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';

/**
 * The shop offers carousel uses one fixed four-line template per card: value,
 * name or scope word, minimum spend, expiry. There is no tap to open and no
 * chevron, and a "First order special" pill shows only when the offer sets it.
 */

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

// A named, store-wide offer with no minimum, no end date and no first-order flag.
const NAMED = {
  code: 'SAVE10', name: 'Ten off', type: 'PERCENTAGE' as const, value: 10, minSpend: null,
  firstOrderOnly: false, appliesToDelivery: false, storeWide: true, productIds: [],
  scopeLabel: 'All products', endsAt: null,
};
// An unnamed, product-scoped offer with a minimum, an end date and the first-order flag.
const SCOPED = {
  code: 'FIRST5', name: null, type: 'FIXED' as const, value: 5, minSpend: 20,
  firstOrderOnly: true, appliesToDelivery: false, storeWide: false, productIds: [1],
  scopeLabel: 'Coffee beans', endsAt: '2020-12-31T23:59:59',
};

function renderShop() {
  return render(
    <MemoryRouter initialEntries={['/kiri']}>
      <Routes>
        <Route path="/:slug/*" element={<StorefrontApp />} />
      </Routes>
    </MemoryRouter>,
  );
}

beforeEach(() => {
  cleanup();
  getStore.mockReset().mockResolvedValue(baseStore);
  getProducts.mockReset().mockResolvedValue([PRODUCT]);
});

describe('shop offers carousel card template', () => {
  it('a named offer shows value, the name, "No min. spend" and "No expiry", with no pill', async () => {
    getOffers.mockReset().mockResolvedValue([NAMED]);
    renderShop();
    await screen.findByText('Latte');

    expect(screen.getByText('10% off')).toBeTruthy();
    expect(screen.getByText('Ten off')).toBeTruthy();        // name used for line 2
    expect(screen.getByText('No min. spend')).toBeTruthy();
    expect(screen.getByText('No expiry')).toBeTruthy();
    expect(screen.queryByText('First order special')).toBeNull();
    // The card is not tappable: the value is not inside a button, and nothing expands.
    expect(screen.getByText('10% off').closest('button')).toBeNull();
    expect(document.querySelector('.no-scrollbar [aria-expanded]')).toBeNull();
  });

  it('an unnamed offer shows the scope word, the minimum, the expiry and a First order special pill', async () => {
    getOffers.mockReset().mockResolvedValue([SCOPED]);
    renderShop();
    await screen.findByText('Latte');

    // No name, product-scoped: line 2 is the short scope word, never the product names.
    expect(screen.getByText('Selected items')).toBeTruthy();
    expect(screen.queryByText('Coffee beans')).toBeNull();
    expect(screen.getByText(/^Min\. spend /)).toBeTruthy();
    // 2020 is not the current year, so the year is shown.
    expect(screen.getByText(/Valid until .*2020/)).toBeTruthy();
    expect(screen.getByText('First order special')).toBeTruthy();
    expect(screen.getByText('Selected items').closest('button')).toBeNull();
  });

  it('shows every card with the same four-line structure', async () => {
    getOffers.mockReset().mockResolvedValue([NAMED, SCOPED]);
    renderShop();
    await screen.findByText('Latte');

    // Both cards are present (one named line, one scope-word line), and only the
    // first-order offer carries the pill, so it appears exactly once.
    expect(screen.getByText('Ten off')).toBeTruthy();
    expect(screen.getByText('Selected items')).toBeTruthy();
    expect(screen.getAllByText('First order special')).toHaveLength(1);
  });
});
