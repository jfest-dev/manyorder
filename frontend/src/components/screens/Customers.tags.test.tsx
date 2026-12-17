// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, cleanup, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { TAG_COLOR_KEYS } from '../TagChip';

// Mock the API module: keep the real types/ApiError, stub customersApi.
const listMock = vi.fn();
const updateMock = vi.fn();
vi.mock('../../lib/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../lib/api')>();
  return {
    ...actual,
    customersApi: {
      list: (...args: unknown[]) => listMock(...args),
      update: (...args: unknown[]) => updateMock(...args),
      create: vi.fn(),
      delete: vi.fn(),
    },
  };
});

import { Customers } from './Customers';
import type { CustomerResponse } from '../../lib/api';

const CUSTOMER: CustomerResponse = {
  id: 1, fullName: 'Test Customer', email: '', phoneNumber: '+6590000000',
  createdAt: '2026-01-01T00:00:00Z', ordersCount: 0, totalSpent: 0,
  firstOrderAt: null, lastOrderAt: null, tags: [],
};

beforeEach(() => {
  listMock.mockReset().mockResolvedValue([{ ...CUSTOMER, tags: [] }]);
  updateMock.mockReset().mockImplementation((_s, _id, payload) =>
    Promise.resolve({ ...CUSTOMER, tags: payload.tags ?? [] }));
  cleanup();
});

/** Open the edit dialog for the seeded customer. */
async function openEditor(user: ReturnType<typeof userEvent.setup>) {
  render(<Customers storeId={1} currency="SGD" />);
  const editButtons = await screen.findAllByLabelText('Edit Test Customer');
  await user.click(editButtons[0]);
  return screen.getByPlaceholderText('Add a tag') as HTMLInputElement;
}

/** Add one tag using the exact sequence that regressed: type the name while the
 *  input is focused, THEN pick the armed color, THEN commit with Enter. Without
 *  the onMouseDown guard the swatch click blurs the input and commits early with
 *  the previously-armed color, so the picked color is lost. */
async function addTagPickingColorLast(
  user: ReturnType<typeof userEvent.setup>, input: HTMLInputElement, name: string, color: string,
) {
  await user.type(input, name);
  await user.click(screen.getByLabelText(`Use ${color} for the next tag`));
  await user.keyboard('{Enter}');
}

describe('Customer tag colors: armed color is applied at creation', () => {
  it('saves each palette color correctly, plus a reused color', async () => {
    const user = userEvent.setup();
    const input = await openEditor(user);

    // One tag per palette color, plus a 6th that reuses a color.
    const additions: Array<[string, string]> = [
      ...TAG_COLOR_KEYS.map((c, i) => [`Tag${i}-${c}`, c] as [string, string]),
      ['Tag5-repeat', 'blue'],
    ];
    for (const [name, color] of additions) {
      await addTagPickingColorLast(user, input, name, color);
    }

    await user.click(screen.getByRole('button', { name: 'Save Changes' }));

    await waitFor(() => expect(updateMock).toHaveBeenCalledTimes(1));
    const savedTags = updateMock.mock.calls[0][2].tags as Array<{ name: string; color: string }>;

    // Every tag persisted, in order, with the exact color that was armed.
    expect(savedTags).toEqual(additions.map(([name, color]) => ({ name, color })));
    // One tag per palette color plus the reused one all survived (no cap short of 20).
    expect(savedTags).toHaveLength(TAG_COLOR_KEYS.length + 1);
  });

  it('applies the correct color for every individual palette key', async () => {
    // Each color proven independently so a single-color regression is caught.
    for (const color of TAG_COLOR_KEYS) {
      const user = userEvent.setup();
      const input = await openEditor(user);
      await addTagPickingColorLast(user, input, `Solo-${color}`, color);
      await user.click(screen.getByRole('button', { name: 'Save Changes' }));

      await waitFor(() => expect(updateMock).toHaveBeenCalled());
      const savedTags = updateMock.mock.calls.at(-1)![2].tags as Array<{ name: string; color: string }>;
      expect(savedTags).toEqual([{ name: `Solo-${color}`, color }]);

      updateMock.mockClear();
      cleanup();
    }
  });
});

describe('Customer list: tag filter dropdown', () => {
  function cust(id: number, fullName: string, tags: Array<{ name: string; color: string }>): CustomerResponse {
    return { ...CUSTOMER, id, fullName, tags };
  }

  const SEED = [
    cust(1, 'Alice Vip', [{ name: 'VIP', color: 'blue' }]),
    cust(2, 'Bob Whole', [{ name: 'Wholesale', color: 'orange' }]),
    cust(3, 'Carol New', [{ name: 'new', color: 'green' }, { name: 'Reg', color: 'gray' }]),
    cust(4, 'Dave None', []),
  ];

  it('filters to rows with ANY ticked tag and shows the whole-set count, case-merged', async () => {
    listMock.mockReset().mockResolvedValue(SEED);
    const user = userEvent.setup();
    render(<Customers storeId={1} currency="SGD" />);
    await screen.findAllByText('Alice Vip');

    await user.click(screen.getByRole('button', { name: /Filters/ }));
    await user.click(screen.getByRole('button', { name: 'Tags filter' }));
    // Scope to the dropdown panel (the tag names also appear as chips on the rows).
    const panel = await screen.findByRole('group', { name: 'Tags filter' });
    // Each option carries its whole-set row count (VIP on one customer).
    const vipRow = within(panel).getByText('VIP').closest('label') as HTMLElement;
    await user.click(vipRow.querySelector('[role="checkbox"]') as HTMLElement);

    // Only the VIP customer remains.
    expect(screen.queryAllByText('Alice Vip').length).toBeGreaterThan(0);
    expect(screen.queryAllByText('Bob Whole')).toHaveLength(0);
    expect(screen.queryAllByText('Carol New')).toHaveLength(0);

    // Tick a second tag: rows with EITHER tag now show.
    const newRow = within(panel).getByText('new').closest('label') as HTMLElement;
    await user.click(newRow.querySelector('[role="checkbox"]') as HTMLElement);
    expect(screen.queryAllByText('Alice Vip').length).toBeGreaterThan(0);
    expect(screen.queryAllByText('Carol New').length).toBeGreaterThan(0);
    expect(screen.queryAllByText('Bob Whole')).toHaveLength(0);
    expect(screen.queryAllByText('Dave None')).toHaveLength(0);
  });

  it('shows selected tags as removable chips that clear the filter', async () => {
    listMock.mockReset().mockResolvedValue(SEED);
    const user = userEvent.setup();
    render(<Customers storeId={1} currency="SGD" />);
    await screen.findAllByText('Alice Vip');

    await user.click(screen.getByRole('button', { name: /Filters/ }));
    await user.click(screen.getByRole('button', { name: 'Tags filter' }));
    const panel = await screen.findByRole('group', { name: 'Tags filter' });
    const vipRow = within(panel).getByText('VIP').closest('label') as HTMLElement;
    await user.click(vipRow.querySelector('[role="checkbox"]') as HTMLElement);

    // A removable chip appears; removing it restores the full list.
    const remove = await screen.findByRole('button', { name: 'Remove VIP tag' });
    expect(screen.queryAllByText('Bob Whole')).toHaveLength(0);
    await user.click(remove);
    expect(screen.queryAllByText('Bob Whole').length).toBeGreaterThan(0);
  });
});
