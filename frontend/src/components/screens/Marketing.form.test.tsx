// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, cleanup } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

const listMock = vi.fn();
const createMock = vi.fn().mockResolvedValue({});
const updateMock = vi.fn().mockResolvedValue({});
const productsListMock = vi.fn();

vi.mock('../../lib/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../lib/api')>();
  return {
    ...actual,
    discountsApi: {
      ...actual.discountsApi,
      list: () => listMock(),
      create: (storeId: number, p: unknown) => createMock(storeId, p),
      update: (storeId: number, id: number, p: unknown) => updateMock(storeId, id, p),
      delete: vi.fn(), reorder: vi.fn(),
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
  updateMock.mockClear().mockResolvedValue({});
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

  it('wraps each section in a bordered box using the card radius', async () => {
    const user = userEvent.setup();
    await openForm(user);
    for (const title of ['What the customer gets', 'Applies to', 'Rules', 'Who sees it']) {
      const box = screen.getByText(title).closest('div') as HTMLElement;
      const style = box.getAttribute('style') ?? '';
      expect(style).toContain('border-radius: var(--card-radius)');
      expect(style).toContain('border: 1px solid var(--border-subtle)');
    }
  });

  it('shows the three benefit choices in one row, each at least 44px tall, no stray 38px', async () => {
    const user = userEvent.setup();
    await openForm(user);
    for (const label of ['Percent off', 'Amount off', 'Free delivery']) {
      const style = screen.getByRole('button', { name: label }).getAttribute('style') ?? '';
      expect(style).toContain('min-height: 44px');
      expect(style).not.toContain('38px');
    }
  });

  it('Who sees it rows are selectable option rows: the chosen one has a 2px black border', async () => {
    const user = userEvent.setup();
    await openForm(user);
    const borderOf = (name: RegExp) => screen.getByRole('button', { name }).getAttribute('style') ?? '';
    // PUBLIC is the default, so its row carries the 2px selected border.
    expect(borderOf(/Shown in shop offers/)).toContain('border: 2px solid var(--primary-solid)');
    expect(borderOf(/Code only/)).toContain('border: 1px solid var(--border-subtle)');
    // Choosing Code only moves the selected border without changing the text.
    await user.click(screen.getByRole('button', { name: /Code only/ }));
    expect(borderOf(/Code only/)).toContain('border: 2px solid var(--primary-solid)');
    expect(borderOf(/Shown in shop offers/)).toContain('border: 1px solid var(--border-subtle)');
  });

  it('shows the renamed Include sale items switch and saves firstOrderOnly and canStackWithSale', async () => {
    const user = userEvent.setup();
    await openForm(user);

    await user.type(screen.getByPlaceholderText('WELCOME10'), 'SAVE5');
    await user.type(screen.getByPlaceholderText('10'), '10');
    await user.click(screen.getByRole('switch', { name: 'First order only' }));
    await user.click(screen.getByRole('switch', { name: 'Include sale items' }));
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

  const discount = (over: Record<string, unknown>) => ({
    id: 9, code: 'SUMMER', name: null, type: 'PERCENTAGE', value: 10, usageLimit: null,
    minSpend: null, usedCount: 0, startsAt: null, endsAt: null, active: true, firstOrderOnly: false,
    canStackWithSale: false, isPublic: true, appliesToDelivery: false, productIds: [], ...over,
  });

  it('the third Who sees it option reads Off, not Draft', async () => {
    const user = userEvent.setup();
    listMock.mockReset().mockResolvedValue([discount({})]);
    render(<ConfirmProvider><Marketing storeId={1} currency="SGD" /></ConfirmProvider>);
    await user.click(await screen.findByLabelText('Edit SUMMER'));
    await screen.findByText('Edit discount');

    expect(screen.getByRole('button', { name: /^Off/ })).toBeTruthy();
    expect(screen.getByText('Saved, not usable until you switch it on')).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Draft/ })).toBeNull();
  });

  it('opening an inactive code preselects Off', async () => {
    const user = userEvent.setup();
    listMock.mockReset().mockResolvedValue([discount({ code: 'OLDC', active: false, isPublic: false })]);
    render(<ConfirmProvider><Marketing storeId={1} currency="SGD" /></ConfirmProvider>);
    await user.click(await screen.findByLabelText('Edit OLDC'));
    await screen.findByText('Edit discount');

    const off = screen.getByRole('button', { name: /^Off/ });
    expect(off.getAttribute('style') ?? '').toContain('border: 2px solid var(--primary-solid)');
  });

  it('saving Off on an existing public code sends active false and keeps isPublic true', async () => {
    const user = userEvent.setup();
    listMock.mockReset().mockResolvedValue([discount({ active: true, isPublic: true })]);
    render(<ConfirmProvider><Marketing storeId={1} currency="SGD" /></ConfirmProvider>);
    await user.click(await screen.findByLabelText('Edit SUMMER'));
    await screen.findByText('Edit discount');

    await user.click(screen.getByRole('button', { name: /^Off/ }));
    await user.click(screen.getByRole('button', { name: 'Save changes' }));

    await waitFor(() => expect(updateMock).toHaveBeenCalled());
    const [, id, payload] = updateMock.mock.calls[0];
    expect(id).toBe(9);
    expect(payload.active).toBe(false);
    // isPublic is preserved from the existing public code, not forced to false.
    expect(payload.isPublic).toBe(true);
  });
});
