// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, cleanup, fireEvent, waitFor } from '@testing-library/react';
import { ConfirmProvider } from '../ConfirmDialog';

const getOrder = vi.fn();
const updateOrder = vi.fn();
const listProducts = vi.fn();

vi.mock('../../lib/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../lib/api')>();
  return {
    ...actual,
    ordersApi: { ...actual.ordersApi, get: (...a: any[]) => getOrder(...a), update: (...a: any[]) => updateOrder(...a) },
    productsApi: { ...actual.productsApi, list: (...a: any[]) => listProducts(...a) },
  };
});

import { EditOrder } from './EditOrder';
import type { Store } from '../../App';

const STORE = { id: '1', name: 'Kiri Brew', slug: 'kiri', color: '#000', currency: 'SGD' } as Store;
const ORDER = {
  id: 70, status: 'PENDING', contactName: 'Mei', customerName: 'Mei', contactEmail: null, contactPhone: '9',
  orderType: 'PICKUP', deliveryAddress: null, notes: null, deliveryFeePending: false, deliveryFee: 0,
  discountAmount: 0, discountCode: null, items: [],
} as any;

beforeEach(() => {
  cleanup();
  getOrder.mockReset().mockResolvedValue(ORDER);
  updateOrder.mockReset().mockResolvedValue({ id: 70 });
  listProducts.mockReset().mockResolvedValue([]);
  window.alert = vi.fn();
});

describe('EditOrder: styled dialog, not a native alert', () => {
  it('shows the update message in the styled dialog, no native alert, and View order navigates', async () => {
    const onNavigate = vi.fn();
    render(<ConfirmProvider><EditOrder store={STORE} orderId={70} onNavigate={onNavigate} /></ConfirmProvider>);
    await screen.findByDisplayValue('Mei');

    fireEvent.click(screen.getByRole('button', { name: /Save Changes/ }));

    const dialog = await screen.findByRole('dialog');
    expect(dialog.textContent).toContain('Order #70 updated');
    expect(window.alert).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'View order' }));
    await waitFor(() => expect(onNavigate).toHaveBeenCalledWith('orders-all'));
  });

  it('shows an update error in the styled dialog, not a native alert', async () => {
    updateOrder.mockRejectedValueOnce(new Error('Could not update order'));
    render(<ConfirmProvider><EditOrder store={STORE} orderId={70} onNavigate={vi.fn()} /></ConfirmProvider>);
    await screen.findByDisplayValue('Mei');

    fireEvent.click(screen.getByRole('button', { name: /Save Changes/ }));

    const dialog = await screen.findByRole('dialog');
    expect(dialog.textContent).toContain('Could not update order');
    expect(window.alert).not.toHaveBeenCalled();
  });

  it('shows nothing then a form skeleton while first loading, never the loading text', async () => {
    getOrder.mockReset().mockReturnValue(new Promise(() => {})); // never resolves
    const { container } = render(<ConfirmProvider><EditOrder store={STORE} orderId={70} onNavigate={vi.fn()} /></ConfirmProvider>);
    expect(container.querySelector('.mo-skeleton')).toBeNull();
    await waitFor(() => expect(container.querySelector('.mo-skeleton')).toBeTruthy());
    expect(screen.queryByText('Loading order…')).toBeNull();
  });

  it('drops the skeleton once the load settles (an error never leaves it showing)', async () => {
    getOrder.mockReset().mockRejectedValue(new Error('nope'));
    const { container } = render(<ConfirmProvider><EditOrder store={STORE} orderId={70} onNavigate={vi.fn()} /></ConfirmProvider>);
    // The load failed, loading ends, the form renders and no skeleton remains.
    await waitFor(() => expect(container.querySelector('.mo-skeleton')).toBeNull());
    expect(await screen.findByText(/Edit Order/)).toBeTruthy();
  });
});
