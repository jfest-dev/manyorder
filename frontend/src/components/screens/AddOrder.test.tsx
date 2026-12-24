// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, cleanup, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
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

// A plain product (no options) and one with a required option group.
const COLD_BREW = { id: 58, name: 'Cold Brew', price: 5, modifierGroups: [] } as any;
const LATTE = {
  id: 59, name: 'Latte', price: 6, modifierGroups: [
    { id: 1, name: 'Milk', minSelect: 1, maxSelect: 1, required: true, sortOrder: 0,
      options: [{ id: 11, name: 'Oat', priceDelta: 0 }, { id: 12, name: 'Soy', priceDelta: 0 }] },
  ],
} as any;
const PRODUCTS = [COLD_BREW, LATTE];

const PREFILL = {
  storeId: 1, requestId: 3, refCode: '7Q4F2M', customerName: 'Demo Buyer', phone: '9',
  orderType: 'PICKUP', deliveryAddress: '', notes: '', originalSnapshot: '2x Cold Brew',
  items: [{ productId: 58, quantity: 2, modifierOptionIds: [] }],
};

beforeEach(() => {
  cleanup();
  mockMatchMedia(false);
  create.mockReset().mockResolvedValue({ id: 123 });
  convert.mockReset().mockResolvedValue({ id: 456 });
  listProducts.mockReset().mockResolvedValue(PRODUCTS);
  pendingConvert = null;
  window.alert = vi.fn();
});

/** Pick a product in the composer's Radix Select (does not press "Add item"). */
async function pickProduct(user: ReturnType<typeof userEvent.setup>, name: RegExp) {
  await user.click(screen.getByLabelText('Product'));
  await user.click(await screen.findByRole('option', { name }));
}

/** Pick a product and press "Add item" so a line is added. */
async function addItem(user: ReturnType<typeof userEvent.setup>, name: RegExp) {
  await pickProduct(user, name);
  await user.click(screen.getByRole('button', { name: /Add item/ }));
}

describe('AddOrder: the order-created popup is the app styled dialog, not a native alert', () => {
  it('Add order: with an item added, shows the styled dialog with the order number and name, no native alert', async () => {
    const user = userEvent.setup();
    const onNavigate = vi.fn();
    render(<ConfirmProvider><AddOrder store={STORE} onNavigate={onNavigate} /></ConfirmProvider>);
    await screen.findByPlaceholderText('Enter customer name');

    await user.type(screen.getByPlaceholderText('Enter customer name'), 'Alice');
    await addItem(user, /Cold Brew/);
    await user.click(screen.getByRole('button', { name: /Create Order/ }));

    const dialog = await screen.findByRole('dialog');
    expect(dialog.textContent).toContain('Order created');
    expect(dialog.textContent).toContain('#123');
    expect(dialog.textContent).toContain('Alice');
    expect(window.alert).not.toHaveBeenCalled();

    await user.click(screen.getByRole('button', { name: 'View order' }));
    await waitFor(() => expect(onNavigate).toHaveBeenCalledWith('orders-all'));
  });

  it('Make order: the styled dialog says the request is now an order, no native alert', async () => {
    pendingConvert = PREFILL;
    const user = userEvent.setup();
    const onNavigate = vi.fn();
    render(<ConfirmProvider><AddOrder store={STORE} onNavigate={onNavigate} /></ConfirmProvider>);
    // The prefill item is added automatically once products load.
    await screen.findByText('Cold Brew');

    await user.click(screen.getByRole('button', { name: /Create Order/ }));

    const dialog = await screen.findByRole('dialog');
    expect(dialog.textContent).toContain('Request 7Q4F2M is now order #456');
    expect(dialog.textContent).toContain('Demo Buyer');
    expect(window.alert).not.toHaveBeenCalled();
    expect(convert).toHaveBeenCalled();
  });

  it('out-of-stock: shows the server error in the styled dialog, not a native alert', async () => {
    create.mockRejectedValueOnce(new Error('Only 0 of Cold Brew left'));
    const user = userEvent.setup();
    render(<ConfirmProvider><AddOrder store={STORE} onNavigate={vi.fn()} /></ConfirmProvider>);
    await screen.findByPlaceholderText('Enter customer name');

    await user.type(screen.getByPlaceholderText('Enter customer name'), 'Alice');
    await addItem(user, /Cold Brew/);
    await user.click(screen.getByRole('button', { name: /Create Order/ }));

    const dialog = await screen.findByRole('dialog');
    expect(dialog.textContent).toContain('Only 0 of Cold Brew left');
    expect(window.alert).not.toHaveBeenCalled();
  });
});

describe('AddOrder: cannot save an empty order', () => {
  it('disables Create Order and shows "Add at least one item." until an item is added', async () => {
    const user = userEvent.setup();
    render(<ConfirmProvider><AddOrder store={STORE} onNavigate={vi.fn()} /></ConfirmProvider>);
    await screen.findByPlaceholderText('Enter customer name');

    const createBtn = () => screen.getByRole('button', { name: /Create Order/ }) as HTMLButtonElement;
    expect(createBtn().disabled).toBe(true);
    expect(screen.getByText('Add at least one item.')).toBeTruthy();

    // A name alone is not enough.
    await user.type(screen.getByPlaceholderText('Enter customer name'), 'Alice');
    expect(createBtn().disabled).toBe(true);

    await addItem(user, /Cold Brew/);
    expect(createBtn().disabled).toBe(false);
    expect(screen.queryByText('Add at least one item.')).toBeNull();
    expect(create).not.toHaveBeenCalled();
  });
});

describe('AddOrder: a picked-but-not-added item is never lost silently', () => {
  it('warns, and "Add and save" adds the picked item then saves', async () => {
    const user = userEvent.setup();
    render(<ConfirmProvider><AddOrder store={STORE} onNavigate={vi.fn()} /></ConfirmProvider>);
    await screen.findByPlaceholderText('Enter customer name');

    await user.type(screen.getByPlaceholderText('Enter customer name'), 'Alice');
    await pickProduct(user, /Cold Brew/); // picked, but NOT added

    await user.click(screen.getByRole('button', { name: /Create Order/ }));
    const dialog = await screen.findByRole('dialog');
    expect(dialog.textContent).toContain("You picked Cold Brew but haven't added it. Add it now?");

    await user.click(screen.getByRole('button', { name: 'Add and save' }));
    await waitFor(() => expect(create).toHaveBeenCalled());
    const payload = create.mock.calls[0][1];
    expect(payload.items).toHaveLength(1);
    expect(payload.items[0].productId).toBe(58);
  });

  it('"Go back" cancels: nothing is saved', async () => {
    const user = userEvent.setup();
    render(<ConfirmProvider><AddOrder store={STORE} onNavigate={vi.fn()} /></ConfirmProvider>);
    await screen.findByPlaceholderText('Enter customer name');

    await user.type(screen.getByPlaceholderText('Enter customer name'), 'Alice');
    await pickProduct(user, /Cold Brew/);

    await user.click(screen.getByRole('button', { name: /Create Order/ }));
    await screen.findByRole('dialog');
    await user.click(screen.getByRole('button', { name: 'Go back' }));

    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(create).not.toHaveBeenCalled();
  });

  it('a required option must be chosen before the item can be added', async () => {
    const user = userEvent.setup();
    render(<ConfirmProvider><AddOrder store={STORE} onNavigate={vi.fn()} /></ConfirmProvider>);
    await screen.findByPlaceholderText('Enter customer name');

    await user.type(screen.getByPlaceholderText('Enter customer name'), 'Alice');
    await pickProduct(user, /Latte/); // has a required "Milk" option, not chosen

    // Add item is blocked until the required option is chosen.
    expect((screen.getByRole('button', { name: /Add item/ }) as HTMLButtonElement).disabled).toBe(true);

    await user.click(screen.getByRole('button', { name: /Create Order/ }));
    const dialog = await screen.findByRole('dialog');
    expect(dialog.textContent).toContain('Choose the required options for Latte');
    expect(create).not.toHaveBeenCalled();
  });
});

describe('AddOrder: delivery needs a phone number', () => {
  it('blocks a delivery order with no phone, with a plain message', async () => {
    const user = userEvent.setup();
    render(<ConfirmProvider><AddOrder store={STORE} onNavigate={vi.fn()} /></ConfirmProvider>);
    await screen.findByPlaceholderText('Enter customer name');

    await user.type(screen.getByPlaceholderText('Enter customer name'), 'Alice');
    await addItem(user, /Cold Brew/);
    await user.click(screen.getByRole('button', { name: 'Delivery' }));

    await user.click(screen.getByRole('button', { name: /Create Order/ }));
    const dialog = await screen.findByRole('dialog');
    expect(dialog.textContent).toContain('A phone number is required for delivery orders.');
    expect(create).not.toHaveBeenCalled();

    // Adding a phone lets it through.
    await user.click(screen.getByRole('button', { name: 'OK' }));
    await user.type(screen.getByPlaceholderText('+65 8123 4567'), '+65 8123 4567');
    await user.click(screen.getByRole('button', { name: /Create Order/ }));
    await waitFor(() => expect(create).toHaveBeenCalled());
  });
});

describe('AddOrder: payment method options follow the store currency', () => {
  async function openPaymentOptions(user: ReturnType<typeof userEvent.setup>, store: Store) {
    render(<ConfirmProvider><AddOrder store={store} onNavigate={vi.fn()} /></ConfirmProvider>);
    await screen.findByPlaceholderText('Enter customer name');
    await user.click(screen.getByLabelText('Payment Method'));
  }

  it('offers the SGD set plus Other for an SGD store', async () => {
    const user = userEvent.setup();
    await openPaymentOptions(user, STORE);
    expect(await screen.findByRole('option', { name: 'PayNow' })).toBeTruthy();
    expect(screen.getByRole('option', { name: 'Cash' })).toBeTruthy();
    expect(screen.getByRole('option', { name: 'Bank Transfer' })).toBeTruthy();
    expect(screen.getByRole('option', { name: 'Other' })).toBeTruthy();
    expect(screen.queryByRole('option', { name: 'QRIS' })).toBeNull();
  });

  it('offers the IDR set plus Other for an IDR store', async () => {
    const user = userEvent.setup();
    await openPaymentOptions(user, { ...STORE, currency: 'IDR' } as Store);
    expect(await screen.findByRole('option', { name: 'QRIS' })).toBeTruthy();
    expect(screen.getByRole('option', { name: 'E-wallet' })).toBeTruthy();
    expect(screen.getByRole('option', { name: 'Bank Transfer' })).toBeTruthy();
    expect(screen.getByRole('option', { name: 'Cash' })).toBeTruthy();
    expect(screen.getByRole('option', { name: 'Other' })).toBeTruthy();
    expect(screen.queryByRole('option', { name: 'PayNow' })).toBeNull();
  });
});
