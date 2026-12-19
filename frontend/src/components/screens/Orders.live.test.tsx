// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, cleanup, within, waitFor, act } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { mockMatchMedia } from '../../test-utils/matchMedia';

const listMock = vi.fn();
const markSeenMock = vi.fn();
const updateStatusMock = vi.fn();
vi.mock('../../lib/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../lib/api')>();
  return {
    ...actual,
    ordersApi: {
      ...actual.ordersApi,
      list: () => listMock(),
      markSeen: () => markSeenMock(),
      updateStatus: (_s: number, _o: number, status: string) => updateStatusMock(status),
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
  whatsappRef: null, paymentMethod: null, customerTags: [],
};
const mk = (id: number, name: string, status = 'PENDING'): OrderResponse => ({
  ...base, id, contactName: name, contactPhone: '9' + id, status, paymentStatus: 'UNPAID',
  orderType: 'PICKUP', source: 'STOREFRONT',
  items: [{ quantity: 1, productName: 'Latte', lineSubtotal: 10, modifiers: [], notes: null }],
} as unknown as OrderResponse);

const O101 = mk(101, 'Ann');
const O102 = mk(102, 'Bob');
const O103 = mk(103, 'Cy');
const O104 = mk(104, 'Di');

const STORE = { id: '1', name: 'Kiri Brew', slug: 'kiri', color: '#000', currency: 'SGD' } as Store;

function renderOrders(onSeen = vi.fn()) {
  const utils = render(
    <MemoryRouter>
      <div data-app-content style={{ overflowY: 'auto' }}>
        <ConfirmProvider>
          <Orders store={STORE} onNavigate={() => {}} canEdit onEditOrder={() => {}} liveTick={0} onSeen={onSeen} />
        </ConfirmProvider>
      </div>
    </MemoryRouter>,
  );
  const container = document.querySelector('[data-app-content]') as HTMLElement;
  const setScrollTop = (n: number) => Object.defineProperty(container, 'scrollTop', { configurable: true, value: n });
  setScrollTop(0);
  const rerenderTick = (tick: number) => utils.rerender(
    <MemoryRouter>
      <div data-app-content style={{ overflowY: 'auto' }}>
        <ConfirmProvider>
          <Orders store={STORE} onNavigate={() => {}} canEdit onEditOrder={() => {}} liveTick={tick} onSeen={onSeen} />
        </ConfirmProvider>
      </div>
    </MemoryRouter>,
  );
  return { ...utils, container, setScrollTop, rerenderTick, onSeen };
}

const flushReload = () => act(async () => { await new Promise((r) => setTimeout(r, 360)); });

beforeEach(() => {
  cleanup();
  listMock.mockReset().mockResolvedValue([O101, O102]);
  markSeenMock.mockReset().mockResolvedValue({ storeId: 1, count: 0 });
  updateStatusMock.mockReset();
  mockMatchMedia(false); // desktop table
});

describe('Orders live updates', () => {
  it('inserts a new order at the top with no skeleton or loading blank, and marks seen', async () => {
    const { rerenderTick, onSeen } = renderOrders();
    expect(await screen.findByText('#101')).toBeTruthy();

    listMock.mockResolvedValue([O103, O101, O102]);
    rerenderTick(1);
    await flushReload();

    expect(await screen.findByText('#103')).toBeTruthy();
    expect(screen.getByText('#101')).toBeTruthy();         // old rows never blanked
    expect(document.querySelector('.mo-skeleton')).toBeNull();
    await waitFor(() => expect(markSeenMock).toHaveBeenCalled());
    expect(onSeen).toHaveBeenCalled();
  });

  it('keeps an expanded row open across a quiet reload', async () => {
    const user = userEvent.setup();
    const { rerenderTick } = renderOrders();
    await screen.findByText('#101');
    await user.click(screen.getByText('#101'));            // expand its detail
    expect(await screen.findByText('ITEMS')).toBeTruthy();

    listMock.mockResolvedValue([O103, O101, O102]);
    rerenderTick(1);
    await flushReload();

    expect(await screen.findByText('#103')).toBeTruthy();
    expect(screen.getByText('ITEMS')).toBeTruthy();         // still expanded
  });

  it('when scrolled down, shows a pill that counts up and does not change the list until tapped', async () => {
    const user = userEvent.setup();
    const { rerenderTick, setScrollTop, onSeen } = renderOrders();
    await screen.findByText('#101');
    setScrollTop(200);                                       // user scrolled into the list

    listMock.mockResolvedValue([O103, O101, O102]);
    rerenderTick(1);
    await flushReload();
    expect(await screen.findByText('1 new order')).toBeTruthy();
    expect(screen.queryByText('#103')).toBeNull();          // list unchanged, no jump
    expect(markSeenMock).not.toHaveBeenCalled();            // not seen while waiting

    listMock.mockResolvedValue([O104, O103, O101, O102]);
    rerenderTick(2);
    await flushReload();
    expect(await screen.findByText('2 new orders')).toBeTruthy();

    await user.click(screen.getByText('2 new orders'));
    expect(await screen.findByText('#103')).toBeTruthy();
    expect(screen.getByText('#104')).toBeTruthy();
    expect(screen.queryByText(/new order/)).toBeNull();     // pill gone
    await waitFor(() => expect(markSeenMock).toHaveBeenCalled());
    expect(onSeen).toHaveBeenCalled();
  });

  it('auto-applies the waiting orders when the user scrolls back to the top', async () => {
    const { rerenderTick, container, setScrollTop } = renderOrders();
    await screen.findByText('#101');
    setScrollTop(200);
    listMock.mockResolvedValue([O103, O101, O102]);
    rerenderTick(1);
    await flushReload();
    expect(await screen.findByText('1 new order')).toBeTruthy();

    setScrollTop(0);
    act(() => { container.dispatchEvent(new Event('scroll')); });
    expect(await screen.findByText('#103')).toBeTruthy();
    expect(screen.queryByText(/new order/)).toBeNull();
    await waitFor(() => expect(markSeenMock).toHaveBeenCalled());
  });

  it('coalesces a burst of ticks into one reload', async () => {
    const { rerenderTick } = renderOrders();
    await screen.findByText('#101');
    expect(listMock).toHaveBeenCalledTimes(1);               // the initial load
    listMock.mockResolvedValue([O103, O101, O102]);
    rerenderTick(1); rerenderTick(2); rerenderTick(3);       // three ticks within ~300ms
    await flushReload();
    expect(await screen.findByText('#103')).toBeTruthy();
    expect(listMock).toHaveBeenCalledTimes(2);               // only one extra reload
  });

  it('keeps a row that is mid status change', async () => {
    const user = userEvent.setup();
    updateStatusMock.mockReturnValue(new Promise(() => {}));  // never resolves: stays busy
    const { rerenderTick } = renderOrders();
    await screen.findByText('#101');
    await user.click(screen.getByText('#101'));
    await user.click(await screen.findByRole('button', { name: 'Mark Confirmed' }));

    // A reload lands while #101 is mid change and reports it as Confirmed.
    listMock.mockResolvedValue([{ ...O101, status: 'CONFIRMED' }, O102]);
    rerenderTick(1);
    await flushReload();

    // The busy row keeps its local (Pending) state, not the server's Confirmed.
    const row = screen.getByText('#101').closest('tr') as HTMLElement;
    expect(within(row).getByText('Pending')).toBeTruthy();
    expect(within(row).queryByText('Confirmed')).toBeNull();
  });

  it('keeps the old list when a quiet reload fails', async () => {
    const { rerenderTick } = renderOrders();
    await screen.findByText('#101');
    listMock.mockRejectedValueOnce(new Error('network'));
    rerenderTick(1);
    await flushReload();
    expect(screen.getByText('#101')).toBeTruthy();
    expect(screen.getByText('#102')).toBeTruthy();
    expect(document.querySelector('.mo-skeleton')).toBeNull();
  });
});
