// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, cleanup, waitFor, fireEvent } from '@testing-library/react';

const trackOrder = vi.fn();
vi.mock('../../lib/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../lib/api')>();
  return { ...actual, storefrontApi: { ...actual.storefrontApi, trackOrder: (t: string) => trackOrder(t) } };
});

import { MyOrdersView } from './MyOrdersView';
import type { SavedOrder } from '../../lib/lastOrder';

const DAY = 24 * 60 * 60 * 1000;

function tracking(status: string, orderType = 'PICKUP', qty = 3) {
  return {
    storeName: 'Kiri Brew', currency: 'SGD', storePhone: null, orderType, notes: null,
    orderNumbers: [25], subtotal: 0, deliveryFee: 0, deliveryFeePending: false, discount: 0, total: 0,
    orders: [{ orderNumber: 25, kind: 'STANDARD', status, items: [{ name: 'Latte', quantity: qty, unitPrice: 1, lineSubtotal: qty, modifiers: [], notes: null }] }],
  };
}

beforeEach(() => { cleanup(); trackOrder.mockReset(); });

describe('MyOrdersView', () => {
  it('renders a card per saved order at once, newest first, with number and date', () => {
    trackOrder.mockReturnValue(new Promise(() => {})); // never resolves: show saved data only
    const orders: SavedOrder[] = [
      { token: 'a', orderNumbers: [25], savedAt: Date.now() },
      { token: 'b', orderNumbers: [20], savedAt: Date.now() - 2 * DAY },
    ];
    render(<MyOrdersView orders={orders} onBack={() => {}} onOpenOrder={() => {}} onCheckAnother={() => {}} />);
    expect(screen.getByText('Order #25')).toBeTruthy();
    expect(screen.getByText('Order #20')).toBeTruthy();
    // Before status loads, line 2 shows only the date.
    expect(screen.getByText('Today')).toBeTruthy();
  });

  it('fills the stage, type and items line and the dots once status loads', async () => {
    trackOrder.mockResolvedValue(tracking('PREPARING', 'PICKUP', 3));
    const orders: SavedOrder[] = [{ token: 'a', orderNumbers: [25], savedAt: Date.now() }];
    const { container } = render(<MyOrdersView orders={orders} onBack={() => {}} onOpenOrder={() => {}} onCheckAnother={() => {}} />);
    expect(await screen.findByText('Preparing')).toBeTruthy();
    expect(screen.getByText('Pickup · 3 items · Today')).toBeTruthy();
    // Four compact pickup dots (6px).
    const dots = Array.from(container.querySelectorAll('span')).filter((s) => s.style.width === '6px');
    expect(dots.length).toBe(4);
  });

  it('shows the cancelled word in red and no dots for a cancelled order', async () => {
    trackOrder.mockResolvedValue(tracking('CANCELLED'));
    const orders: SavedOrder[] = [{ token: 'a', orderNumbers: [25], savedAt: Date.now() }];
    const { container } = render(<MyOrdersView orders={orders} onBack={() => {}} onOpenOrder={() => {}} onCheckAnother={() => {}} />);
    const stage = await screen.findByText('Cancelled');
    expect(stage.style.color).toBe('rgb(185, 28, 28)'); // #B91C1C
    const dots = Array.from(container.querySelectorAll('span')).filter((s) => s.style.width === '6px');
    expect(dots.length).toBe(0);
  });

  it('keeps a card with number and date only when its status call fails', async () => {
    trackOrder.mockRejectedValue(new Error('boom'));
    const orders: SavedOrder[] = [{ token: 'a', orderNumbers: [25], savedAt: Date.now() }];
    render(<MyOrdersView orders={orders} onBack={() => {}} onOpenOrder={() => {}} onCheckAnother={() => {}} />);
    await waitFor(() => expect(trackOrder).toHaveBeenCalled());
    expect(screen.getByText('Order #25')).toBeTruthy();
    expect(screen.getByText('Today')).toBeTruthy();
    expect(screen.queryByText(/item/)).toBeNull(); // no type/items line
  });

  it('opens an order when its card is tapped', () => {
    trackOrder.mockReturnValue(new Promise(() => {}));
    const onOpen = vi.fn();
    const orders: SavedOrder[] = [{ token: 'tok1', orderNumbers: [25], savedAt: Date.now() }];
    render(<MyOrdersView orders={orders} onBack={() => {}} onOpenOrder={onOpen} onCheckAnother={() => {}} />);
    fireEvent.click(screen.getByText('Order #25'));
    expect(onOpen).toHaveBeenCalledWith('tok1');
  });

  it('calls onFinished once when a loaded order is finished and not already marked', async () => {
    trackOrder.mockResolvedValue(tracking('DELIVERED', 'DELIVERY'));
    const onFinished = vi.fn();
    const orders: SavedOrder[] = [{ token: 'a', orderNumbers: [25], savedAt: Date.now() }];
    render(<MyOrdersView orders={orders} onBack={() => {}} onOpenOrder={() => {}} onCheckAnother={() => {}} onFinished={onFinished} />);
    await screen.findByText('Delivered');
    expect(onFinished).toHaveBeenCalledWith('a');
  });

  it('does not call onFinished for an order already marked finished', async () => {
    trackOrder.mockResolvedValue(tracking('DELIVERED', 'DELIVERY'));
    const onFinished = vi.fn();
    const orders: SavedOrder[] = [{ token: 'a', orderNumbers: [25], savedAt: Date.now(), finishedAt: Date.now() }];
    render(<MyOrdersView orders={orders} onBack={() => {}} onOpenOrder={() => {}} onCheckAnother={() => {}} onFinished={onFinished} />);
    await screen.findByText('Delivered');
    expect(onFinished).not.toHaveBeenCalled();
  });

  it('shows a split title and Check another order button', () => {
    trackOrder.mockReturnValue(new Promise(() => {}));
    const onCheck = vi.fn();
    const orders: SavedOrder[] = [{ token: 'a', orderNumbers: [21, 22], savedAt: Date.now() }];
    render(<MyOrdersView orders={orders} onBack={() => {}} onOpenOrder={() => {}} onCheckAnother={onCheck} />);
    expect(screen.getByText('Orders #21, #22')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Check another order' }));
    expect(onCheck).toHaveBeenCalled();
  });
});
