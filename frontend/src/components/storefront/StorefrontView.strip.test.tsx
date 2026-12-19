// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, cleanup, screen, fireEvent, act } from '@testing-library/react';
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

describe('StorefrontView recent-order strip card', () => {
  it('shows a card with the order number, the subline and both buttons', () => {
    renderView({ recentOrder: recent, onOpenRecentOrder: vi.fn(), onDismissRecentOrder: vi.fn() });
    expect(screen.getByText('Your order #128')).toBeTruthy();
    expect(screen.getByText("Check how it's going")).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Track order' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Hide' })).toBeTruthy();
  });

  it('pluralises the title and lists numbers comma-joined for a split order', () => {
    renderView({ recentOrder: { ...recent, orderNumbers: [128, 129] }, onOpenRecentOrder: vi.fn() });
    expect(screen.getByText('Your orders #128, #129')).toBeTruthy();
  });

  it('opens the order from Track order and does not forget it from Hide', () => {
    const onOpen = vi.fn();
    const onHide = vi.fn();
    renderView({ recentOrder: recent, onOpenRecentOrder: onOpen, onDismissRecentOrder: onHide });
    fireEvent.click(screen.getByRole('button', { name: 'Track order' }));
    expect(onOpen).toHaveBeenCalledWith('tok1');
    fireEvent.click(screen.getByRole('button', { name: 'Hide' }));
    expect(onHide).toHaveBeenCalled();
  });

  it('has no chevron or close icon', () => {
    const { container } = renderView({ recentOrder: recent, onOpenRecentOrder: vi.fn() });
    expect(screen.queryByLabelText('Dismiss')).toBeNull();
    // The Track order and Hide buttons carry no svg icons.
    const stripButtons = screen.getByText('Your order #128').parentElement?.querySelectorAll('button') ?? [];
    stripButtons.forEach((b) => expect(b.querySelector('svg')).toBeNull());
    expect(container).toBeTruthy();
  });

  it('replaces the card with a note after Hide that clears itself after about 10 seconds', () => {
    vi.useFakeTimers();
    try {
      renderView({ recentOrder: recent, onOpenRecentOrder: vi.fn(), onDismissRecentOrder: vi.fn() });
      fireEvent.click(screen.getByRole('button', { name: 'Hide' }));
      // Card gone, note shown in its place.
      expect(screen.queryByText('Your order #128')).toBeNull();
      const note = screen.getByText('Hidden. You can find your order under My order.');
      expect(note.style.color).toBe('rgb(107, 107, 107)'); // #6B6B6B
      // Still there at 8 seconds (longer than the old timing).
      act(() => { vi.advanceTimersByTime(8000); });
      expect(screen.queryByText('Hidden. You can find your order under My order.')).toBeTruthy();
      // Gone by about 10 seconds.
      act(() => { vi.advanceTimersByTime(2000); });
      expect(screen.queryByText('Hidden. You can find your order under My order.')).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  it('shows the My order pill with a package icon', () => {
    renderView({ recentOrder: null, onMyOrder: vi.fn() });
    const pill = screen.getByRole('button', { name: 'My order' });
    expect(pill.querySelector('svg')).toBeTruthy();
  });

  it('shows no strip when there is no recent order', () => {
    renderView({ recentOrder: null });
    expect(screen.queryByText(/Your order/)).toBeNull();
    expect(screen.queryByRole('button', { name: 'Track order' })).toBeNull();
  });

  it('shows no strip in preview mode', () => {
    renderView({ recentOrder: recent, preview: true });
    expect(screen.queryByText(/Your order/)).toBeNull();
  });
});
