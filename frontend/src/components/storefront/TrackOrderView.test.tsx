// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, cleanup, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';

const trackOrder = vi.fn();
vi.mock('../../lib/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../lib/api')>();
  return { ...actual, storefrontApi: { ...actual.storefrontApi, trackOrder: () => trackOrder() } };
});

import { TrackOrderView } from './TrackOrderView';
import { ApiError } from '../../lib/api';

const RESULT = {
  storeName: 'Kiri Brew', storeSlug: 'kiri-brew', currency: 'SGD', storePhone: '+65 9123 4567',
  orderType: 'PICKUP', notes: null, orderNumbers: [12],
  subtotal: 10, deliveryFee: 0, deliveryFeePending: false, discount: 0, total: 10,
  orders: [{
    orderNumber: 12, kind: 'STANDARD', status: 'PREPARING',
    items: [{ name: 'Latte', quantity: 2, unitPrice: 5, lineSubtotal: 10, modifiers: [], notes: null }],
  }],
};

function renderAt(token: string) {
  return render(
    <MemoryRouter initialEntries={[`/track/${token}`]}>
      <Routes><Route path="/track/:token" element={<TrackOrderView />} /></Routes>
    </MemoryRouter>,
  );
}

/** The step labels of the progress bar for the currently rendered order card. */
function stepLabels(): string[] {
  return Array.from(document.querySelectorAll('span'))
    .map((s) => s.textContent ?? '')
    .filter((t) => ['Received', 'Confirmed', 'Preparing', 'Ready', 'Out for delivery', 'Delivered'].includes(t));
}

beforeEach(() => {
  cleanup();
  document.head.querySelectorAll('meta[name="robots"], meta[name="referrer"]').forEach((m) => m.remove());
  trackOrder.mockReset().mockResolvedValue(RESULT);
});

describe('TrackOrderView', () => {
  it('shows the order, total and fulfilment, and sets noindex + no-referrer', async () => {
    renderAt('tok123');

    expect(await screen.findByText('Order #12')).toBeTruthy();
    expect(screen.getByText('2 x Latte')).toBeTruthy();
    // Store name and fulfilment word on one grey line.
    expect(screen.getByText('Kiri Brew · Pickup')).toBeTruthy();
    expect(screen.queryByText('This page updates by itself.')).toBeNull();

    expect(document.querySelector('meta[name="robots"]')?.getAttribute('content')).toContain('noindex');
    expect(document.querySelector('meta[name="referrer"]')?.getAttribute('content')).toBe('no-referrer');
  });

  it('shows the pickup steps for a pickup order', async () => {
    renderAt('tok123');
    await screen.findByText('Order #12');
    expect(stepLabels()).toEqual(['Received', 'Confirmed', 'Preparing', 'Ready']);
  });

  it('shows the delivery steps for a delivery order', async () => {
    trackOrder.mockReset().mockResolvedValue({
      ...RESULT, orderType: 'DELIVERY',
      orders: [{ ...RESULT.orders[0], status: 'OUT_FOR_DELIVERY' }],
    });
    renderAt('tok123');
    await screen.findByText('Order #12');
    expect(stepLabels()).toEqual(['Received', 'Confirmed', 'Preparing', 'Out for delivery', 'Delivered']);
  });

  it('marks the current step bold and leaves later steps at normal weight', async () => {
    renderAt('tok123'); // PREPARING pickup -> Preparing current
    await screen.findByText('Order #12');
    const preparing = screen.getByText('Preparing');
    const ready = screen.getByText('Ready');
    expect(preparing.style.fontWeight).toBe('700');
    expect(ready.style.fontWeight).toBe('400');
  });

  it('shows a cancelled notice and no progress bar for a cancelled order', async () => {
    trackOrder.mockReset().mockResolvedValue({
      ...RESULT, orders: [{ ...RESULT.orders[0], status: 'CANCELLED' }],
    });
    renderAt('tok123');
    expect(await screen.findByText('This order was cancelled')).toBeTruthy();
    expect(stepLabels()).toEqual([]);
  });

  it('shows one card with its number and kind per order when split', async () => {
    trackOrder.mockReset().mockResolvedValue({
      ...RESULT,
      orderNumbers: [12, 13],
      orders: [
        { orderNumber: 12, kind: 'READY', status: 'PREPARING', items: [{ name: 'Latte', quantity: 1, unitPrice: 5, lineSubtotal: 5, modifiers: [], notes: null }] },
        { orderNumber: 13, kind: 'PREORDER', status: 'PENDING', items: [{ name: 'Beans', quantity: 1, unitPrice: 8, lineSubtotal: 8, modifiers: [], notes: null }] },
      ],
    });
    renderAt('tok123');
    expect(await screen.findByText('Order #12 · Ready now')).toBeTruthy();
    expect(screen.getByText('Order #13 · Pre-order')).toBeTruthy();
    // Each card draws its own progress bar (two sets of step labels).
    expect(stepLabels().filter((l) => l === 'Received')).toHaveLength(2);
  });

  it('shows the friendlier not-valid-link card for an unknown token', async () => {
    trackOrder.mockReset().mockRejectedValue(new ApiError(404, 'Order not found.'));
    renderAt('bogus');
    expect(await screen.findByText("This link doesn't work")).toBeTruthy();
    expect(screen.getByText('The link may be incomplete. You can check your order with your order number and phone number instead.')).toBeTruthy();
  });

  it('keeps the last good view when a background refresh fails', async () => {
    vi.useFakeTimers();
    try {
      trackOrder.mockReset().mockResolvedValueOnce(RESULT).mockRejectedValue(new Error('network'));
      renderAt('tok123');
      await vi.waitFor(() => expect(screen.getByText('Order #12')).toBeTruthy());
      await vi.advanceTimersByTimeAsync(60_000);
      // The failed refresh leaves the order on screen, not the error state.
      expect(screen.getByText('Order #12')).toBeTruthy();
      expect(screen.queryByText(/could not load your order/)).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  it('Message on WhatsApp opens a chat in the outlined style, no token', async () => {
    renderAt('tok123');
    const link = await screen.findByRole('link', { name: /Message on WhatsApp/i });
    const href = link.getAttribute('href') ?? '';
    expect(href.startsWith('https://wa.me/6591234567')).toBe(true);
    expect(decodeURIComponent(href)).toContain('Hi Kiri Brew, thanks for preparing my order #12!');
    expect(href).not.toContain('tok123'); // never the tracking token
    const style = link.getAttribute('style') ?? '';
    expect(style).toContain('1.5px solid rgb(37, 211, 102)');
    expect(style).toContain('rgb(7, 94, 84)');
  });

  it('Message on WhatsApp follows the status: cancelled order', async () => {
    trackOrder.mockReset().mockResolvedValue({
      ...RESULT,
      orders: [{ ...RESULT.orders[0], status: 'CANCELLED' }],
    });
    renderAt('tok123');
    const link = await screen.findByRole('link', { name: /Message on WhatsApp/i });
    const href = decodeURIComponent(link.getAttribute('href') ?? '');
    expect(href).toContain('Hi Kiri Brew, I noticed my order #12 was cancelled. Could you let me know what happened? Thank you!');
  });

  it('Message on WhatsApp names every order of a split checkout with different statuses', async () => {
    trackOrder.mockReset().mockResolvedValue({
      ...RESULT,
      orderNumbers: [12, 13],
      orders: [
        { ...RESULT.orders[0], orderNumber: 12, status: 'PREPARING' },
        { ...RESULT.orders[0], orderNumber: 13, status: 'READY' },
      ],
    });
    renderAt('tok123');
    const link = await screen.findByRole('link', { name: /Message on WhatsApp/i });
    const href = decodeURIComponent(link.getAttribute('href') ?? '');
    expect(href).toContain("Hi Kiri Brew, I'm checking in on my orders #12 and #13. Thank you!");
  });

  it('hides the Contact button when the store has no number', async () => {
    trackOrder.mockReset().mockResolvedValue({ ...RESULT, storePhone: null });
    renderAt('tok123');
    await screen.findByText('Order #12');
    expect(screen.queryByRole('link', { name: /on WhatsApp/i })).toBeNull();
  });

  it('shows a Back to shop button linking to the shop when a slug is present', async () => {
    renderAt('tok123');
    const back = await screen.findByRole('link', { name: 'Back to shop' });
    expect(back.getAttribute('href')).toBe('/kiri-brew');
  });

  it('hides the Back to shop button when there is no store slug', async () => {
    trackOrder.mockReset().mockResolvedValue({ ...RESULT, storeSlug: '' });
    renderAt('tok123');
    await screen.findByText('Order #12');
    expect(screen.queryByRole('link', { name: 'Back to shop' })).toBeNull();
  });

  it('shows "To be confirmed" for a pending delivery fee', async () => {
    trackOrder.mockReset().mockResolvedValue({ ...RESULT, orderType: 'DELIVERY', deliveryFee: 0, deliveryFeePending: true });
    renderAt('tok123');
    await screen.findByText('Order #12');
    expect(screen.getByText('To be confirmed')).toBeTruthy();
  });

  it('shows nothing then a header + progress + card skeleton while first loading, never a loading line', async () => {
    trackOrder.mockReset().mockReturnValue(new Promise(() => {})); // never resolves
    const { container } = renderAt('tok123');
    expect(container.querySelector('.mo-skeleton')).toBeNull();
    await waitFor(() => expect(container.querySelectorAll('.mo-skeleton').length).toBeGreaterThanOrEqual(3));
    expect(screen.queryByText('Loading your order…')).toBeNull();
  });
});
