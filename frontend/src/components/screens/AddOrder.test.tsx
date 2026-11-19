// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, cleanup, fireEvent, waitFor } from '@testing-library/react';
import { mockMatchMedia } from '../../test-utils/matchMedia';
import { ConfirmProvider } from '../ConfirmDialog';

const create = vi.fn();
const convert = vi.fn();
const listProducts = vi.fn();
let pendingConvert: any = null;

vi.mock('../../lib/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../lib/api')>();
  return {
    ...actual,
    productsApi: { ...actual.productsApi, list: (...a: any[]) => listProducts(...a) },
    ordersApi: { ...actual.ordersApi, create: (...a: any[]) => create(...a) },
    whatsappRequestsApi: { ...actual.whatsappRequestsApi, convert: (...a: any[]) => convert(...a) },
  };
});
vi.mock('../../lib/whatsappConvert', () => ({ takePendingConvert: () => pendingConvert }));

import { AddOrder } from './AddOrder';
import type { Store } from '../../App';

const STORE = { id: '1', name: 'Kiri Brew', slug: 'kiri', color: '#000', currency: 'SGD' } as Store;
const PREFILL = {
  storeId: 1, requestId: 3, refCode: '7Q4F2M', customerName: 'Demo Buyer', phone: '9',
  orderType: 'PICKUP', deliveryAddress: '', notes: '', originalSnapshot: '2x Hot Chocolate', items: [],
};

beforeEach(() => {
  cleanup();
  mockMatchMedia(false);
  create.mockReset().mockResolvedValue({ id: 123 });
  convert.mockReset().mockResolvedValue({ id: 456 });
  listProducts.mockReset().mockResolvedValue([]);
  pendingConvert = null;
  window.alert = vi.fn();
});

describe('AddOrder — the order-created popup is the app styled dialog, not a native alert', () => {
  it('Add order: shows the styled dialog with the order number and name, no native alert, and View order navigates', async () => {
    const onNavigate = vi.fn();
    render(<ConfirmProvider><AddOrder store={STORE} onNavigate={onNavigate} /></ConfirmProvider>);
    await screen.findByPlaceholderText('Enter customer name');

    fireEvent.change(screen.getByPlaceholderText('Enter customer name'), { target: { value: 'Alice' } });
    fireEvent.click(screen.getByRole('button', { name: /Create Order/ }));

    const dialog = await screen.findByRole('dialog');
    expect(dialog.textContent).toContain('Order created');
    expect(dialog.textContent).toContain('#123');
    expect(dialog.textContent).toContain('Alice');
    // No native browser popup was used.
    expect(window.alert).not.toHaveBeenCalled();

    // The single button works and takes the seller to Orders.
    fireEvent.click(screen.getByRole('button', { name: 'View order' }));
    await waitFor(() => expect(onNavigate).toHaveBeenCalledWith('orders-all'));
  });

  it('Make order: the styled dialog says the request is now an order, no native alert, and View order navigates', async () => {
    pendingConvert = PREFILL;
    const onNavigate = vi.fn();
    render(<ConfirmProvider><AddOrder store={STORE} onNavigate={onNavigate} /></ConfirmProvider>);
    await screen.findByRole('button', { name: /Create Order/ });

    fireEvent.click(screen.getByRole('button', { name: /Create Order/ }));

    const dialog = await screen.findByRole('dialog');
    expect(dialog.textContent).toContain('Request 7Q4F2M is now order #456');
    expect(dialog.textContent).toContain('Demo Buyer');
    expect(window.alert).not.toHaveBeenCalled();
    expect(convert).toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'View order' }));
    await waitFor(() => expect(onNavigate).toHaveBeenCalledWith('orders-all'));
  });

  it('out-of-stock: shows the server error in the styled dialog, not a native alert', async () => {
    create.mockRejectedValueOnce(new Error('"Cappuccino" is out of stock.'));
    render(<ConfirmProvider><AddOrder store={STORE} onNavigate={vi.fn()} /></ConfirmProvider>);
    await screen.findByPlaceholderText('Enter customer name');

    fireEvent.change(screen.getByPlaceholderText('Enter customer name'), { target: { value: 'Alice' } });
    fireEvent.click(screen.getByRole('button', { name: /Create Order/ }));

    const dialog = await screen.findByRole('dialog');
    expect(dialog.textContent).toContain('"Cappuccino" is out of stock.');
    expect(window.alert).not.toHaveBeenCalled();
  });
});
