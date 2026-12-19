// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, cleanup, screen, fireEvent } from '@testing-library/react';
import { StorefrontView } from './StorefrontView';
import type { StorefrontStore } from './storefrontTypes';
import type { ProductResponse } from '../../lib/api';
import type { SavedOrder } from '../../lib/lastOrder';

const store = {
  id: 7, name: 'Kiri Brew', slug: 'kiri', storeDescription: null, address: null,
  operatingHours: null, currency: 'SGD', themeColor: null, logoUrl: null, phoneNumber: null,
  paymentInstruction: null, deliveryFee: null, deliveryFeeConfigured: false,
  freeDeliveryThreshold: null, deliveryToBeConfirmedMessage: null, fulfilmentMode: 'BOTH',
  itemNotesEnabled: false, totalItemsSold: 0,
} as unknown as StorefrontStore;

const PRODUCT = {
  id: 1, merchantId: 7, name: 'Latte', description: null, price: 6, salePrice: null,
  saleStartsAt: null, saleEndsAt: null, onSale: false, effectivePrice: 6, isActive: true,
  categoryId: null, categoryName: null, categoryDisplayOrder: null, stock: 10, sku: null,
  photoUrl: null, preOrder: false, preOrderReadyDate: null, preOrderReadyTimeStart: null,
  preOrderReadyTimeEnd: null, preOrderNote: null, modifierGroups: [], unitsSold: 0,
  createdAt: '2026-01-01T00:00:00',
} as unknown as ProductResponse;

const recent: SavedOrder = { token: 'tok1', orderNumbers: [128], savedAt: Date.now() };

function renderView(props: Partial<React.ComponentProps<typeof StorefrontView>>) {
  return render(
    <StorefrontView store={store} products={[PRODUCT]} {...props} />,
  );
}

beforeEach(() => cleanup());

describe('StorefrontView recent-order strip', () => {
  it('shows the strip with the order number when a recent order is present', () => {
    renderView({ recentOrder: recent, onOpenRecentOrder: vi.fn(), onDismissRecentOrder: vi.fn() });
    expect(screen.getByText('Track your order #128')).toBeTruthy();
  });

  it('lists all numbers comma-joined for a split order', () => {
    renderView({ recentOrder: { ...recent, orderNumbers: [128, 129] }, onOpenRecentOrder: vi.fn() });
    expect(screen.getByText('Track your order #128, #129')).toBeTruthy();
  });

  it('opens the saved order when tapped', () => {
    const onOpen = vi.fn();
    renderView({ recentOrder: recent, onOpenRecentOrder: onOpen });
    fireEvent.click(screen.getByText('Track your order #128'));
    expect(onOpen).toHaveBeenCalledWith('tok1');
  });

  it('dismisses via a 44px close button labelled Dismiss', () => {
    const onDismiss = vi.fn();
    renderView({ recentOrder: recent, onDismissRecentOrder: onDismiss });
    const close = screen.getByLabelText('Dismiss');
    expect(close.style.width).toBe('44px');
    expect(close.style.height).toBe('44px');
    fireEvent.click(close);
    expect(onDismiss).toHaveBeenCalled();
  });

  it('shows no strip when there is no recent order', () => {
    renderView({ recentOrder: null });
    expect(screen.queryByText(/Track your order/)).toBeNull();
    expect(screen.queryByLabelText('Dismiss')).toBeNull();
  });

  it('shows no strip in preview mode', () => {
    renderView({ recentOrder: recent, preview: true });
    expect(screen.queryByText(/Track your order/)).toBeNull();
  });
});
