// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, cleanup, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';

const listMock = vi.fn();
vi.mock('../../lib/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../lib/api')>();
  return { ...actual, ordersApi: { ...actual.ordersApi, list: () => listMock() } };
});

import { Orders } from './Orders';
import type { OrderResponse } from '../../lib/api';
import type { Store } from '../../App';

const base = {
  customerId: null, customerName: null, merchantId: 1, merchantName: 'Kiri Brew',
  paymentMethod: null, paymentReference: null, contactEmail: null, deliveryAddress: null, notes: null,
  createdAt: '2026-11-08T00:00:00Z', subtotal: 10, deliveryFee: 0, deliveryFeePending: false,
  discountAmount: 0, deliveryDiscount: 0, discountCode: null, orderGroupId: null, totalAmount: 10,
  customerTags: [], items: [],
};
const ORDERS = [
  { ...base, id: 1, contactName: 'Ann', contactPhone: '91', status: 'PENDING', paymentStatus: 'UNPAID', orderType: 'PICKUP', source: 'STOREFRONT', whatsappRef: null },
  { ...base, id: 2, contactName: 'Bob', contactPhone: '92', status: 'CONFIRMED', paymentStatus: 'PAID', orderType: 'DELIVERY', source: 'STOREFRONT', whatsappRef: 'WA-2' },
  { ...base, id: 3, contactName: 'Cat', contactPhone: '93', status: 'COMPLETED', paymentStatus: 'PAID', orderType: 'PICKUP', source: 'MANUAL', whatsappRef: null },
  { ...base, id: 4, contactName: 'Dee', contactPhone: '94', status: 'CONFIRMED', paymentStatus: 'UNPAID', orderType: 'DELIVERY', source: 'STOREFRONT', whatsappRef: null },
] as unknown as OrderResponse[];

const STORE = { id: '1', name: 'Kiri Brew', slug: 'kiri', color: '#000', currency: 'SGD' } as Store;
const renderOrders = () => render(<MemoryRouter><Orders store={STORE} onNavigate={() => {}} /></MemoryRouter>);

beforeEach(() => {
  cleanup();
  listMock.mockReset().mockResolvedValue(ORDERS);
  window.matchMedia = ((q: string) => ({
    matches: false, media: q, onchange: null,
    addEventListener: () => {}, removeEventListener: () => {},
    addListener: () => {}, removeListener: () => {}, dispatchEvent: () => false,
  } as unknown as MediaQueryList));
});

const openPanel = async (user: ReturnType<typeof userEvent.setup>) => {
  await user.click(screen.getByRole('button', { name: /Filters/ }));
  return screen.getByRole('dialog', { name: 'Filters' });
};

describe('Orders: filter panel', () => {
  it('shows labelled groups with per-option counts', async () => {
    const user = userEvent.setup();
    renderOrders();
    await screen.findByText('Ann');
    const panel = await openPanel(user);
    expect(within(panel).getByText('ORDER STATUS')).toBeTruthy();
    expect(within(panel).getByText('PAYMENT')).toBeTruthy();
    expect(within(panel).getByText('TYPE')).toBeTruthy();
    expect(within(panel).getByText('SOURCE')).toBeTruthy();
    expect(within(panel).getByText('DATE')).toBeTruthy();
    // The DATE group uses the shared date range control.
    expect(within(panel).getByRole('button', { name: 'Date range' })).toBeTruthy();
    // Counts reflect the data.
    expect(within(panel).getByRole('button', { name: 'Confirmed (2)' })).toBeTruthy();
    expect(within(panel).getByRole('button', { name: 'Pending (1)' })).toBeTruthy();
    expect(within(panel).getByRole('button', { name: 'Paid (2)' })).toBeTruthy();
    expect(within(panel).getByRole('button', { name: 'Pickup (2)' })).toBeTruthy();
    expect(within(panel).getByRole('button', { name: 'App (2)' })).toBeTruthy();
  });

  it('selecting a status filters the list, badges the Filters button, and adds a chip', async () => {
    const user = userEvent.setup();
    renderOrders();
    await screen.findByText('Ann');
    const panel = await openPanel(user);
    await user.click(within(panel).getByRole('button', { name: 'Confirmed (2)' }));
    await user.click(within(panel).getByRole('button', { name: /Show 2 orders/ }));

    // Only the two confirmed orders remain.
    expect(screen.getByText('Bob')).toBeTruthy();
    expect(screen.getByText('Dee')).toBeTruthy();
    expect(screen.queryByText('Ann')).toBeNull();
    expect(screen.queryByText('Cat')).toBeNull();
    // The Filters button carries the active count and a removable chip appears.
    expect(screen.getByRole('button', { name: /Filters, 1 active/ })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Remove Confirmed' })).toBeTruthy();
  });

  it('combines two groups and clears everything with Clear all', async () => {
    const user = userEvent.setup();
    renderOrders();
    await screen.findByText('Ann');
    let panel = await openPanel(user);
    await user.click(within(panel).getByRole('button', { name: 'Confirmed (2)' }));
    await user.click(within(panel).getByRole('button', { name: /Paid/ })); // now Confirmed AND Paid
    await user.click(within(panel).getByRole('button', { name: /Show 1 order/ }));
    expect(screen.getByText('Bob')).toBeTruthy(); // confirmed + paid
    expect(screen.queryByText('Dee')).toBeNull(); // confirmed but unpaid

    // Clear all (the chip-row button) resets to every order.
    await user.click(screen.getByRole('button', { name: 'Clear all' }));
    expect(screen.getByText('Ann')).toBeTruthy();
    expect(screen.getByText('Cat')).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Filters, / })).toBeNull();
  });
});

describe('Orders: tag filter group', () => {
  const TAGGED = [
    { ...ORDERS[0], customerTags: [{ name: 'VIP', color: 'blue' }] },          // Ann
    { ...ORDERS[1], customerTags: [{ name: 'vip', color: 'blue' }] },          // Bob (same tag, other casing)
    { ...ORDERS[2], customerTags: [{ name: 'Wholesale', color: 'orange' }] },  // Cat
    { ...ORDERS[3], customerTags: [] },                                        // Dee
  ] as unknown as OrderResponse[];

  // Use the desktop inline panel so the dropdown's portalled popover is reachable.
  const desktop = () => {
    window.matchMedia = ((q: string) => ({
      matches: /min-width/.test(q), media: q, onchange: null,
      addEventListener: () => {}, removeEventListener: () => {},
      addListener: () => {}, removeListener: () => {}, dispatchEvent: () => false,
    } as unknown as MediaQueryList));
  };

  it('filters by ANY ticked tag, counts rows (merging casings), and adds a removable chip', async () => {
    desktop();
    listMock.mockReset().mockResolvedValue(TAGGED);
    const user = userEvent.setup();
    renderOrders();
    await screen.findByText('Ann');

    await user.click(screen.getByRole('button', { name: /Filters/ }));
    expect(screen.getByText('TAG')).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Tags filter' }));
    const group = await screen.findByRole('group', { name: 'Tags filter' });

    // VIP merges 'VIP' and 'vip' into one option counting 2 rows.
    const vipRow = within(group).getByText('VIP').closest('label') as HTMLElement;
    expect(within(vipRow).getByText('2')).toBeTruthy();
    await user.click(within(group).getByRole('checkbox', { name: 'VIP' }));

    // Only the two VIP-tagged orders remain (live, inline panel).
    expect(screen.getByText('Ann')).toBeTruthy();
    expect(screen.getByText('Bob')).toBeTruthy();
    expect(screen.queryByText('Cat')).toBeNull();
    expect(screen.queryByText('Dee')).toBeNull();

    // A removable tag chip appears and the Filters button is badged.
    expect(screen.getByRole('button', { name: 'Remove VIP tag' })).toBeTruthy();
    expect(screen.getByRole('button', { name: /Filters, 1 active/ })).toBeTruthy();

    // Removing the chip restores every order.
    await user.click(screen.getByRole('button', { name: 'Remove VIP tag' }));
    expect(screen.getByText('Cat')).toBeTruthy();
    expect(screen.getByText('Dee')).toBeTruthy();
  });
});
