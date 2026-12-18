// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, cleanup, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

const listMock = vi.fn();
const updateMock = vi.fn();
vi.mock('../../lib/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../lib/api')>();
  return {
    ...actual,
    discountsApi: {
      ...actual.discountsApi,
      list: () => listMock(),
      update: (...args: unknown[]) => updateMock(...args),
      create: vi.fn(), delete: vi.fn(), reorder: vi.fn(),
    },
    productsApi: { ...actual.productsApi, list: () => Promise.resolve([]) },
  };
});

import { Marketing } from './Marketing';
import { ConfirmProvider } from '../ConfirmDialog';
import type { DiscountResponse } from '../../lib/api';

const base: DiscountResponse = {
  id: 7, code: 'SAVE10', name: null, type: 'PERCENTAGE', value: 10, usageLimit: null,
  minSpend: null, usedCount: 0, startsAt: null, endsAt: null, active: true, firstOrderOnly: false,
  canStackWithSale: false, isPublic: true, appliesToDelivery: false, productIds: [],
} as unknown as DiscountResponse;

function renderList(d: DiscountResponse) {
  listMock.mockReset().mockResolvedValue([d]);
  render(<ConfirmProvider><Marketing storeId={1} currency="SGD" /></ConfirmProvider>);
}

beforeEach(() => {
  cleanup();
  updateMock.mockReset();
});

describe('Marketing merchant list on/off switch', () => {
  it('switching an active code off sends only { active: false } and leaves isPublic alone', async () => {
    const user = userEvent.setup();
    updateMock.mockResolvedValue({ ...base, active: false }); // server keeps isPublic true
    renderList(base);
    const sw = await screen.findByRole('switch', { name: 'Active' });

    await user.click(sw);

    await waitFor(() => expect(updateMock).toHaveBeenCalledTimes(1));
    expect(updateMock.mock.calls[0]).toEqual([1, 7, { active: false }]);
    // Only active was sent: isPublic must not be part of the payload.
    expect(updateMock.mock.calls[0][2]).not.toHaveProperty('isPublic');
    // The switch reflects the new state.
    expect((await screen.findByRole('switch')).getAttribute('aria-checked')).toBe('false');
  });

  it('switching an inactive code on sends only { active: true }', async () => {
    const user = userEvent.setup();
    updateMock.mockResolvedValue({ ...base, active: true });
    renderList({ ...base, active: false });
    const sw = await screen.findByRole('switch', { name: 'Off' });

    await user.click(sw);

    await waitFor(() => expect(updateMock).toHaveBeenCalledTimes(1));
    expect(updateMock.mock.calls[0]).toEqual([1, 7, { active: true }]);
    expect(updateMock.mock.calls[0][2]).not.toHaveProperty('isPublic');
  });

  it('on failure it shows a message and puts the switch back', async () => {
    const user = userEvent.setup();
    updateMock.mockRejectedValue(new Error('network')); // not an ApiError, so the generic copy
    renderList(base);
    const sw = await screen.findByRole('switch', { name: 'Active' });
    expect(sw.getAttribute('aria-checked')).toBe('true');

    await user.click(sw);

    expect(await screen.findByText('Could not change the discount.')).toBeTruthy();
    // Reverted: the switch is checked again.
    await waitFor(() => expect(screen.getByRole('switch').getAttribute('aria-checked')).toBe('true'));
  });

  it('disables the switch while the change is saving', async () => {
    const user = userEvent.setup();
    updateMock.mockReturnValue(new Promise(() => {})); // never resolves: stays saving
    renderList(base);
    const sw = await screen.findByRole('switch', { name: 'Active' });

    await user.click(sw);

    await waitFor(() => expect((screen.getByRole('switch') as HTMLButtonElement).disabled).toBe(true));
  });
});
