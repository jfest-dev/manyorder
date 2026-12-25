// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, cleanup, within, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { mockMatchMedia } from '../../test-utils/matchMedia';

const listMock = vi.fn();
const updateStatusMock = vi.fn();
const updatePaymentMock = vi.fn();

vi.mock('../../lib/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../lib/api')>();
  return {
    ...actual,
    ordersApi: {
      ...actual.ordersApi,
      list: () => listMock(),
      updateStatus: (storeId: number, orderId: number, status: string, opts?: any) =>
        updateStatusMock(storeId, orderId, status, opts),
      updatePaymentStatus: (storeId: number, orderId: number, paymentStatus: string) =>
        updatePaymentMock(storeId, orderId, paymentStatus),
    },
  };
});

import { Orders } from './Orders';
import { ConfirmProvider } from '../ConfirmDialog';
import type { OrderResponse } from '../../lib/api';
import type { Store } from '../../App';

const base = {
  customerId: null, customerName: null, merchantId: 1, merchantName: 'Kiri Brew',
  paymentReference: null, contactEmail: null, deliveryAddress: null, notes: null,
  createdAt: '2026-11-08T09:00:00Z', subtotal: 10, deliveryFee: 0, deliveryFeePending: false,
  discountAmount: 0, deliveryDiscount: 0, discountCode: null, orderGroupId: null, totalAmount: 10,
  whatsappRef: null, orderType: 'PICKUP', source: 'STOREFRONT', paymentMethod: null, customerTags: [],
  items: [{ quantity: 1, productName: 'Latte', lineSubtotal: 10, modifiers: [], notes: null }],
};
const mk = (id: number, contactName: string, status: string, paymentStatus: string) =>
  ({ ...base, id, contactName, contactPhone: '91', status, paymentStatus } as unknown as OrderResponse);

const PAID_ACTIVE = mk(201, 'Active Paid', 'CONFIRMED', 'PAID');
const UNPAID_READY = mk(202, 'Ready Unpaid', 'READY', 'UNPAID');
const UNPAID_PENDING = mk(203, 'Pending Unpaid', 'PENDING', 'UNPAID');
const PAID_PENDING = mk(204, 'Pending Paid', 'PENDING', 'PAID');
const FINISHED_PAID = mk(205, 'Done Paid', 'COMPLETED', 'PAID');

const STORE = { id: '1', name: 'Kiri Brew', slug: 'kiri', color: '#000', currency: 'SGD' } as Store;

const renderMerchant = () =>
  render(
    <ConfirmProvider>
      <MemoryRouter><Orders store={STORE} onNavigate={() => {}} /></MemoryRouter>
    </ConfirmProvider>,
  );

/** Expand the order row with the given customer name, returning its detail panel. */
async function expand(name: string): Promise<HTMLElement> {
  const row = await waitFor(() => {
    const r = screen.getByText(name).closest('tr');
    if (!r) throw new Error('row not ready');
    return r as HTMLElement;
  });
  await userEvent.click(row);
  return await waitFor(() => {
    const panel = document.querySelector('.orders-detail') as HTMLElement | null;
    if (!panel) throw new Error('detail not open');
    return panel;
  });
}

beforeEach(() => {
  cleanup();
  updateStatusMock.mockReset().mockImplementation((_s, id, status) => Promise.resolve(mk(id, 'X', status, 'PAID')));
  updatePaymentMock.mockReset().mockImplementation((_s, id, p) => Promise.resolve(mk(id, 'X', 'CANCELLED', p)));
  mockMatchMedia(false); // desktop: rows expand to show the status/payment controls
});

describe('Orders payment and status consistency (UI)', () => {
  it('hides the Refunded button on an unpaid order', async () => {
    listMock.mockResolvedValue([UNPAID_PENDING]);
    renderMerchant();
    const unpaid = await expand('Pending Unpaid');
    expect(within(unpaid).queryByRole('button', { name: 'REFUNDED' })).toBeNull();
  });

  it('shows the Refunded button on a paid order', async () => {
    listMock.mockResolvedValue([PAID_PENDING]);
    renderMerchant();
    const paid = await expand('Pending Paid');
    expect(within(paid).getByRole('button', { name: 'REFUNDED' })).toBeTruthy();
  });

  it('cancelling a paid order asks to also refund, and Yes sends the refund flag', async () => {
    listMock.mockResolvedValue([PAID_ACTIVE]);
    renderMerchant();
    const panel = await expand('Active Paid');

    await userEvent.click(within(panel).getByRole('button', { name: 'Cancel Order' }));
    expect(await screen.findByText('Also mark as refunded?', { exact: false })).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: 'Yes' }));

    await waitFor(() => expect(updateStatusMock).toHaveBeenCalled());
    expect(updateStatusMock.mock.calls[0][2]).toBe('CANCELLED');
    expect(updateStatusMock.mock.calls[0][3]).toEqual({ refund: true });
  });

  it('cancelling a paid order with No cancels without a refund', async () => {
    listMock.mockResolvedValue([PAID_ACTIVE]);
    renderMerchant();
    const panel = await expand('Active Paid');

    await userEvent.click(within(panel).getByRole('button', { name: 'Cancel Order' }));
    await userEvent.click(await screen.findByRole('button', { name: 'No' }));

    await waitFor(() => expect(updateStatusMock).toHaveBeenCalled());
    expect(updateStatusMock.mock.calls[0][3]).toEqual({ refund: false });
  });

  it('finishing an unpaid order asks if the customer paid; Yes marks it paid', async () => {
    listMock.mockResolvedValue([UNPAID_READY]);
    renderMerchant();
    const panel = await expand('Ready Unpaid');

    await userEvent.click(within(panel).getByRole('button', { name: 'Mark Completed' }));
    expect(await screen.findByText('Has the customer paid?')).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: 'Yes, mark as paid' }));

    await waitFor(() => expect(updateStatusMock).toHaveBeenCalled());
    expect(updateStatusMock.mock.calls[0][2]).toBe('COMPLETED');
    expect(updateStatusMock.mock.calls[0][3]).toEqual({ markPaid: true });
  });

  it('refunding an active paid order confirms refund and cancel, then refunds', async () => {
    listMock.mockResolvedValue([PAID_ACTIVE]);
    renderMerchant();
    const panel = await expand('Active Paid');

    await userEvent.click(within(panel).getByRole('button', { name: 'REFUNDED' }));
    expect(await screen.findByText('Refund and cancel this order?', { exact: false })).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: 'Refund and cancel' }));

    await waitFor(() => expect(updatePaymentMock).toHaveBeenCalled());
    expect(updatePaymentMock.mock.calls[0][2]).toBe('REFUNDED');
  });

  it('a forward status tap confirms first, and Update sends the change', async () => {
    listMock.mockResolvedValue([PAID_PENDING]);
    renderMerchant();
    const panel = await expand('Pending Paid');

    await userEvent.click(within(panel).getByRole('button', { name: 'Mark Confirmed' }));
    expect(await screen.findByText('Mark order #204 as Confirmed?')).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: 'Update' }));

    await waitFor(() => expect(updateStatusMock).toHaveBeenCalled());
    expect(updateStatusMock.mock.calls[0][2]).toBe('CONFIRMED');
    expect(updateStatusMock.mock.calls[0][3]).toBeUndefined();
  });

  it('dismissing the forward status confirm changes nothing', async () => {
    listMock.mockResolvedValue([PAID_PENDING]);
    renderMerchant();
    const panel = await expand('Pending Paid');

    await userEvent.click(within(panel).getByRole('button', { name: 'Mark Confirmed' }));
    await userEvent.click(await screen.findByRole('button', { name: 'Cancel' }));

    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(updateStatusMock).not.toHaveBeenCalled();
    // The card is still open and the control is still usable (busy state cleared).
    expect(within(panel).getByRole('button', { name: 'Mark Confirmed' })).toBeTruthy();
  });

  it('marking an order paid confirms with a revenue note', async () => {
    listMock.mockResolvedValue([UNPAID_READY]);
    renderMerchant();
    const panel = await expand('Ready Unpaid');

    await userEvent.click(within(panel).getByRole('button', { name: 'PAID' }));
    expect(await screen.findByText('Mark order #202 as paid? It will count in revenue.')).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: 'Mark as paid' }));

    await waitFor(() => expect(updatePaymentMock).toHaveBeenCalled());
    expect(updatePaymentMock.mock.calls[0][2]).toBe('PAID');
  });

  it('marking an order unpaid confirms with a revenue note', async () => {
    listMock.mockResolvedValue([PAID_PENDING]);
    renderMerchant();
    const panel = await expand('Pending Paid');

    await userEvent.click(within(panel).getByRole('button', { name: 'UNPAID' }));
    expect(await screen.findByText('Mark order #204 as unpaid? It will no longer count in revenue.')).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: 'Mark as unpaid' }));

    await waitFor(() => expect(updatePaymentMock).toHaveBeenCalled());
    expect(updatePaymentMock.mock.calls[0][2]).toBe('UNPAID');
  });

  it('refunding a finished order confirms without cancelling, then refunds', async () => {
    listMock.mockResolvedValue([FINISHED_PAID]);
    renderMerchant();
    const panel = await expand('Done Paid');

    await userEvent.click(within(panel).getByRole('button', { name: 'REFUNDED' }));
    expect(await screen.findByText('Mark as refunded?', { exact: false })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Keep as paid' })).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: 'Mark as refunded' }));

    await waitFor(() => expect(updatePaymentMock).toHaveBeenCalled());
    expect(updatePaymentMock.mock.calls[0][2]).toBe('REFUNDED');
  });

  it('closing the confirm with the X changes nothing (part 3)', async () => {
    listMock.mockResolvedValue([PAID_PENDING]);
    renderMerchant();
    const panel = await expand('Pending Paid');

    await userEvent.click(within(panel).getByRole('button', { name: 'Mark Confirmed' }));
    await screen.findByRole('dialog');
    await userEvent.click(screen.getByRole('button', { name: 'Close' }));

    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(updateStatusMock).not.toHaveBeenCalled();
  });
});

describe('Orders phone card stays open on a control tap (part 1 root cause)', () => {
  beforeEach(() => mockMatchMedia(true)); // phone: the list renders as tappable cards

  it('tapping a status control inside the expanded card does not collapse it', async () => {
    listMock.mockResolvedValue([PAID_PENDING]);
    renderMerchant();

    const card = await waitFor(() => {
      const r = screen.getByText('Pending Paid').closest('.mo-table-card-row');
      if (!r) throw new Error('card not ready');
      return r as HTMLElement;
    });
    await userEvent.click(card); // open the card
    const detail = await waitFor(() => {
      const d = document.querySelector('.mo-table-card-detail') as HTMLElement | null;
      if (!d) throw new Error('detail not open');
      return d;
    });

    await userEvent.click(within(detail).getByRole('button', { name: 'Mark Confirmed' }));

    // The confirm opens AND the card is still expanded (the tap did not toggle it shut).
    expect(await screen.findByText('Mark order #204 as Confirmed?')).toBeTruthy();
    expect(document.querySelector('.mo-table-card-detail')).not.toBeNull();
  });
});
