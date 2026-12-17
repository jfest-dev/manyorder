// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, cleanup } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

const listMock = vi.fn();
const createMock = vi.fn().mockResolvedValue({});
const productsListMock = vi.fn();

vi.mock('../../lib/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../lib/api')>();
  return {
    ...actual,
    discountsApi: {
      ...actual.discountsApi,
      list: () => listMock(),
      create: (storeId: number, p: unknown) => createMock(storeId, p),
      update: vi.fn(), delete: vi.fn(), reorder: vi.fn(),
    },
    productsApi: { ...actual.productsApi, list: () => productsListMock() },
  };
});

import { Marketing } from './Marketing';
import { ConfirmProvider } from '../ConfirmDialog';

beforeEach(() => {
  cleanup();
  listMock.mockReset().mockResolvedValue([]);
  createMock.mockClear();
  productsListMock.mockReset().mockResolvedValue([
    { id: 1, name: 'Latte', price: 5, stock: 10, isActive: true, preOrder: false, unitsSold: 0, categoryName: null, categoryDisplayOrder: null, sku: null, photoUrl: null },
    { id: 2, name: 'Mocha', price: 6, stock: 10, isActive: true, preOrder: false, unitsSold: 0, categoryName: null, categoryDisplayOrder: null, sku: null, photoUrl: null },
  ]);
});

async function openForm(user: ReturnType<typeof userEvent.setup>) {
  render(<ConfirmProvider><Marketing storeId={1} currency="SGD" /></ConfirmProvider>);
  await user.click(await screen.findByRole('button', { name: /Add Discount/i }));
  await screen.findByText('New discount');
}

describe('Marketing form', () => {
  it('has the sections in order and no Advanced fold', async () => {
    const user = userEvent.setup();
    await openForm(user);

    // The plan's groups are all present and visible.
    expect(screen.getByText('What the customer gets')).toBeTruthy();
    expect(screen.getByText('Applies to')).toBeTruthy();
    expect(screen.getByText('Rules')).toBeTruthy();
    expect(screen.getByText('Who sees it')).toBeTruthy();
    // The three "what the customer gets" choices.
    expect(screen.getByRole('button', { name: 'Percent off' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Amount off' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Free delivery' })).toBeTruthy();
    // No Advanced fold anywhere.
    expect(screen.queryByText(/Advanced/i)).toBeNull();
  });

  it('shows both rule switches and saves firstOrderOnly and canStackWithSale', async () => {
    const user = userEvent.setup();
    await openForm(user);

    await user.type(screen.getByPlaceholderText('WELCOME10'), 'SAVE5');
    await user.type(screen.getByPlaceholderText('10'), '10');
    await user.click(screen.getByRole('switch', { name: 'First order only' }));
    await user.click(screen.getByRole('switch', { name: 'Works on items already on sale' }));
    await user.click(screen.getByRole('button', { name: 'Create discount' }));

    await waitFor(() => expect(createMock).toHaveBeenCalled());
    const payload = createMock.mock.calls[0][1];
    expect(payload.firstOrderOnly).toBe(true);
    expect(payload.canStackWithSale).toBe(true);
    // Default benefit is Percent off on the whole order, shown in shop offers.
    expect(payload.type).toBe('PERCENTAGE');
    expect(payload.value).toBe(10);
    expect(payload.isPublic).toBe(true);
    expect(payload.active).toBe(true);
  });

  it('Free delivery hides the value field and the Applies to choice, and saves FREE_DELIVERY', async () => {
    const user = userEvent.setup();
    await openForm(user);

    await user.click(screen.getByRole('button', { name: 'Free delivery' }));
    // The value field and the whole Applies to group are gone.
    expect(screen.queryByPlaceholderText('10')).toBeNull();
    expect(screen.queryByText('Applies to')).toBeNull();

    await user.type(screen.getByPlaceholderText('WELCOME10'), 'FREESHIP');
    await user.click(screen.getByRole('button', { name: 'Create discount' }));

    await waitFor(() => expect(createMock).toHaveBeenCalled());
    const payload = createMock.mock.calls[0][1];
    expect(payload.type).toBe('FREE_DELIVERY');
    expect(payload.value).toBe(0);
    expect(payload.appliesToDelivery).toBe(false);
    expect(payload.productIds).toEqual([]);
  });

  it('Amount off plus Selected products maps to FIXED with the picked product ids', async () => {
    const user = userEvent.setup();
    await openForm(user);

    await user.click(screen.getByRole('button', { name: 'Amount off' }));
    await user.click(screen.getByRole('button', { name: 'Selected products' }));
    // The product picker appears; tick Latte.
    await user.click(await screen.findByLabelText('Include Latte'));
    // Amount off money field (value in major units).
    await user.type(screen.getByPlaceholderText('5.50'), '5');
    await user.type(screen.getByPlaceholderText('WELCOME10'), 'FIVE');
    await user.click(screen.getByRole('button', { name: 'Create discount' }));

    await waitFor(() => expect(createMock).toHaveBeenCalled());
    const payload = createMock.mock.calls[0][1];
    expect(payload.type).toBe('FIXED');
    expect(payload.value).toBe(5);
    expect(payload.appliesToDelivery).toBe(false);
    expect(payload.productIds).toEqual([1]);
  });
});
