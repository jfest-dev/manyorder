// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, cleanup, waitFor, act } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';

type NewOrderEvent = { storeId: number; orderId: number; orderNumber: number };

// A mutable signed-in user so one file can cover both a merchant and an admin.
let authUser: Record<string, unknown> = {
  userId: 1, fullName: 'Owner', email: 'owner@store.test', role: 'MERCHANT', staffStoreId: null, verified: true,
};
vi.mock('./context/AuthContext', () => ({
  useAuth: () => ({ user: authUser, isAuthenticated: true, logout: vi.fn(), refreshUser: vi.fn() }),
}));

// Capture the stream's onNewOrder instead of opening a real connection. The hook is
// only mounted by the merchant app, so in an admin session it is never called.
let capturedOnNewOrder: ((e: NewOrderEvent) => void) | null = null;
vi.mock('./hooks/useOrderStream', () => ({
  useOrderStream: (opts: { onNewOrder: (e: NewOrderEvent) => void }) => { capturedOnNewOrder = opts.onNewOrder; },
}));

let unseenImpl: () => Promise<Array<{ storeId: number; count: number }>> = () => Promise.resolve([]);
const markSeen = vi.fn(() => Promise.resolve({ storeId: 1, count: 0 }));
vi.mock('./lib/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./lib/api')>();
  return {
    ...actual,
    storesApi: { ...actual.storesApi, list: () => Promise.resolve(STORES_RESPONSE) },
    ordersApi: { ...actual.ordersApi, unseenCounts: () => unseenImpl(), markSeen: () => markSeen() },
  };
});

import App from './App';
import { ConfirmProvider } from './components/ConfirmDialog';

const mkStore = (id: number, name: string, slug: string) => ({
  id, name, slug, themeColor: '#000', logoUrl: null, currency: 'SGD', businessType: 'Cafe',
  email: `${slug}@kiri.test`, phone: '+6581234567', emailVerified: true, suspended: false,
  itemNotesEnabled: false, notifyNewOrderEmail: true, notifyLowStockEmail: false,
  notifyNewOrderWhatsapp: false, notifyUrgentWhatsapp: false, whatsappVerified: false,
  fulfilmentMode: 'BOTH', streetAddress: null, city: null, postalCode: null,
  deliveryFee: null, freeDeliveryThreshold: null, deliveryToBeConfirmedMessage: null,
  storeDescription: null, operatingHours: null, paymentInstruction: null, createdAt: '2026-01-01T00:00:00Z',
});
let STORES_RESPONSE: { stores: unknown[]; count: number; limit: number; supportEmail: string } = {
  stores: [mkStore(1, 'Kiri Brew', 'kiri')], count: 1, limit: 3, supportEmail: 'help@manyorder.test',
};

function renderApp() {
  render(
    <MemoryRouter initialEntries={['/app']}>
      <ConfirmProvider><App /></ConfirmProvider>
    </MemoryRouter>,
  );
}

const fire = (e: NewOrderEvent) => act(() => { capturedOnNewOrder?.(e); });

beforeEach(() => {
  cleanup();
  capturedOnNewOrder = null;
  markSeen.mockClear();
  authUser = { userId: 1, fullName: 'Owner', email: 'owner@store.test', role: 'MERCHANT', staffStoreId: null, verified: true };
  STORES_RESPONSE = { stores: [mkStore(1, 'Kiri Brew', 'kiri')], count: 1, limit: 3, supportEmail: 'help@manyorder.test' };
  unseenImpl = () => Promise.resolve([]);
  window.matchMedia = window.matchMedia || ((q: string) => ({
    matches: false, media: q, onchange: null,
    addEventListener: () => {}, removeEventListener: () => {},
    addListener: () => {}, removeListener: () => {}, dispatchEvent: () => false,
  } as unknown as MediaQueryList));
});

afterEach(() => { vi.useRealTimers(); });

describe('Global new order notice', () => {
  it('shows on a non Orders screen and counts up, one at a time', async () => {
    renderApp();
    await screen.findByText('Dashboard');             // the shell is up
    await waitFor(() => expect(capturedOnNewOrder).not.toBeNull());

    fire({ storeId: 1, orderId: 5, orderNumber: 55 });
    expect(screen.getByText('1 new order')).toBeTruthy();

    fire({ storeId: 1, orderId: 6, orderNumber: 56 });
    expect(screen.getByText('2 new orders')).toBeTruthy();
    expect(screen.queryByText('1 new order')).toBeNull();  // one notice, not a stack
  });

  it('tapping the notice clears it', async () => {
    const user = userEvent.setup();
    renderApp();
    await screen.findByText('Dashboard');
    await waitFor(() => expect(capturedOnNewOrder).not.toBeNull());

    fire({ storeId: 1, orderId: 5, orderNumber: 55 });
    await user.click(screen.getByText('1 new order'));
    expect(screen.queryByText('1 new order')).toBeNull();
  });

  it('fades out after 8 seconds and then counts from 1 again', async () => {
    renderApp();
    await screen.findByText('Dashboard');
    await waitFor(() => expect(capturedOnNewOrder).not.toBeNull());

    vi.useFakeTimers();
    fire({ storeId: 1, orderId: 5, orderNumber: 55 });
    expect(screen.getByText('1 new order')).toBeTruthy();

    act(() => { vi.advanceTimersByTime(8000); });
    expect(screen.queryByText('1 new order')).toBeNull();

    fire({ storeId: 1, orderId: 6, orderNumber: 56 });
    expect(screen.getByText('1 new order')).toBeTruthy();   // restarted from 1, not "2"
  });

  it('names the store when the order is for another store (multi store owner)', async () => {
    STORES_RESPONSE = {
      stores: [mkStore(1, 'Kiri Brew', 'kiri'), mkStore(2, 'Harbour Deli', 'harbour')],
      count: 2, limit: 3, supportEmail: 'help@manyorder.test',
    };
    renderApp();
    await screen.findByText('Dashboard');
    await waitFor(() => expect(capturedOnNewOrder).not.toBeNull());

    fire({ storeId: 2, orderId: 9, orderNumber: 90 });
    expect(screen.getByText('1 new order at Harbour Deli')).toBeTruthy();
  });

  it('does not show when the Orders list of that store is the active screen', async () => {
    render(
      <MemoryRouter initialEntries={['/app?screen=orders-all']}>
        <ConfirmProvider><App /></ConfirmProvider>
      </MemoryRouter>,
    );
    await screen.findByText('Dashboard');                      // shell up, on the Orders screen
    await waitFor(() => expect(capturedOnNewOrder).not.toBeNull());

    fire({ storeId: 1, orderId: 5, orderNumber: 55 });
    expect(screen.queryByText('1 new order')).toBeNull();      // the list pill handles it, no global notice
  });

  it('is never mounted for an admin session', async () => {
    authUser = { userId: 2, fullName: 'Admin', email: 'admin@manyorder.test', role: 'ADMIN', staffStoreId: null, verified: true };
    render(
      <MemoryRouter initialEntries={['/admin']}>
        <ConfirmProvider><App /></ConfirmProvider>
      </MemoryRouter>,
    );
    // Give the admin tree time to settle; the merchant stream hook must never run.
    await new Promise((r) => setTimeout(r, 50));
    expect(capturedOnNewOrder).toBeNull();
  });
});

describe('Sidebar pending badge', () => {
  it('shows the count and opening Orders does not clear it', async () => {
    const user = userEvent.setup();
    unseenImpl = () => Promise.resolve([{ storeId: 1, count: 3 }]);
    renderApp();
    await screen.findByText('Dashboard');
    await waitFor(() => expect(screen.getByLabelText('3 new')).toBeTruthy());

    await user.click(screen.getByText('Orders'));              // expand the Orders section
    await user.click(await screen.findByText('All Orders'));   // open the Orders list
    await waitFor(() => expect(markSeen).toHaveBeenCalled());   // still called (clears the WhatsApp part)
    // The order part is pending-based, so the number stays after opening Orders.
    await waitFor(() => expect(screen.getByLabelText('3 new')).toBeTruthy());
  });
});
