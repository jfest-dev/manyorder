// @vitest-environment jsdom
import { describe, it, expect, beforeEach } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';

import { CheckoutView } from './CheckoutView';
import type { PublicStoreResponse, PublicOffer } from '../../lib/api';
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

const FIRST_ORDER_OFFER: PublicOffer = {
  code: 'WELCOME', name: 'Welcome deal', type: 'PERCENTAGE', value: 10, minSpend: null,
  firstOrderOnly: true, appliesToDelivery: false, storeWide: true, productIds: [],
  scopeLabel: 'All products', endsAt: null,
};

beforeEach(() => { cleanup(); });

describe('Checkout offer card wording', () => {
  it('shows the First order special pill, not the old First order only text', () => {
    render(<CheckoutView store={STORE} items={ITEMS} onBack={() => {}} onPlaced={() => {}} offers={[FIRST_ORDER_OFFER]} />);
    expect(screen.getByText('First order special')).toBeTruthy();
    expect(screen.queryByText('First order only')).toBeNull();
  });
});
