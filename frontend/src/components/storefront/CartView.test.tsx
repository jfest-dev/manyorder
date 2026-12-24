// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { CartView } from './CartView';
import type { CartLine } from './storefrontTypes';
import type { StockAdjustment } from '../../lib/cart';

const line = {
  signature: 'p1',
  product: { id: 1, name: 'Latte', stock: 10, preOrder: false },
  quantity: 2,
  unitPrice: 5,
  lineSubtotal: 10,
  originalUnitPrice: 5,
  lineSaving: 0,
  selectedOptions: [],
} as unknown as CartLine;

const saleLine = {
  signature: 'p2',
  product: { id: 2, name: 'Mocha', stock: 10, preOrder: false },
  quantity: 2,
  unitPrice: 5,
  lineSubtotal: 10,
  originalUnitPrice: 8,
  lineSaving: 6,
  selectedOptions: [],
} as unknown as CartLine;

function renderCart(props: Partial<Parameters<typeof CartView>[0]> = {}) {
  const onCheckout = vi.fn();
  const onOpen = vi.fn();
  render(
    <CartView
      items={[line]}
      currency="SGD"
      onQtyChange={vi.fn()}
      onRemove={vi.fn()}
      onCheckout={onCheckout}
      onOpen={onOpen}
      onBack={vi.fn()}
      {...props}
    />,
  );
  return { onCheckout, onOpen };
}

beforeEach(() => cleanup());

describe('CartView checkout + background stock check', () => {
  it('shows an enabled Checkout button with no status text, and checks out immediately', async () => {
    const user = userEvent.setup();
    const { onCheckout } = renderCart();

    const btn = screen.getByRole('button', { name: 'Checkout' });
    expect((btn as HTMLButtonElement).disabled).toBe(false);
    expect(screen.queryByText(/Checking stock/i)).toBeNull();

    await user.click(btn);
    expect(onCheckout).toHaveBeenCalledTimes(1);
  });

  it('runs the background stock check once when the cart opens', () => {
    const { onOpen } = renderCart();
    expect(onOpen).toHaveBeenCalledTimes(1);
  });

  it('shows the cart-updated banner when a line was clamped to live stock', () => {
    const adj: StockAdjustment[] = [
      { productId: 1, name: 'Latte', previousQty: 5, newQty: 2, removed: false },
    ];
    renderCart({ stockAdjustments: adj });
    expect(screen.getByText('Your cart was updated')).toBeTruthy();
    expect(screen.getByText('Latte: 2 left')).toBeTruthy();
  });
});

describe('CartView sale price and savings', () => {
  it('shows one price only and no savings line when nothing is on sale', () => {
    renderCart();
    expect(screen.getByText('S$5.00 each')).toBeTruthy();
    expect(screen.queryByText(/You save/)).toBeNull();
  });

  it('shows the promo price with the struck original and a standalone You save line on a sale line', () => {
    renderCart({ items: [saleLine] });
    const struck = screen.getByText('S$8.00');
    expect(struck.style.textDecoration).toContain('line-through');
    expect(screen.getByText('You save S$6.00')).toBeTruthy();
  });

  it('shows the original subtotal struck beside the sale subtotal when the cart saves', () => {
    renderCart({ items: [saleLine] });
    // subtotal 10, saving 6, so the original subtotal is 16.
    const struck = screen.getByText('S$16.00');
    expect(struck.style.textDecoration).toContain('line-through');
    expect(screen.getAllByText('S$10.00').length).toBeGreaterThan(0);
  });

  it('shows no struck subtotal when nothing is on sale', () => {
    renderCart();
    const struck = screen.queryAllByText('S$10.00').filter((e) => e.style.textDecoration.includes('line-through'));
    expect(struck.length).toBe(0);
  });

  it('stacks the struck original subtotal after the subtotal in the right column', () => {
    renderCart({ items: [saleLine] });
    const struck = screen.getByText('S$16.00');
    const col = struck.parentElement as HTMLElement;
    expect(col.firstElementChild?.textContent).toBe('S$10.00'); // subtotal paid on top
    expect(col.lastElementChild).toBe(struck); // struck original directly below
    expect(struck.style.textDecoration).toContain('line-through');
  });
});
