// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, cleanup, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { mockMatchMedia } from '../../test-utils/matchMedia';

const listMock = vi.fn();
const createMock = vi.fn();

vi.mock('../../lib/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../lib/api')>();
  return {
    ...actual,
    categoriesApi: {
      ...actual.categoriesApi,
      list: () => listMock(),
      create: (_storeId: number, payload: unknown) => createMock(payload),
    },
  };
});

import { Categories } from './Categories';

beforeEach(() => {
  cleanup();
  mockMatchMedia(false);
  listMock.mockReset().mockResolvedValue([
    { id: 1, name: 'Coffee', color: '#8B5CF6', productCount: 3, displayOrder: 0 },
  ]);
  createMock.mockReset().mockResolvedValue({ id: 2, name: 'Drinks', color: null, productCount: 0, displayOrder: 1 });
});

describe('Categories without colour', () => {
  it('has no colour picker in the Add Category form', async () => {
    const user = userEvent.setup();
    render(<Categories storeId={5} />);
    await screen.findByText('Coffee');

    await user.click(screen.getByRole('button', { name: /Add Category/i }));
    // The name field is there…
    expect(await screen.findByText('Category Name')).toBeTruthy();
    // …but the colour picker is gone.
    expect(screen.queryByText('Category Color')).toBeNull();
    expect(screen.queryByText('Category Colour')).toBeNull();
  });

  it('creates a category without sending a colour', async () => {
    const user = userEvent.setup();
    render(<Categories storeId={5} />);
    await screen.findByText('Coffee');

    await user.click(screen.getByRole('button', { name: /Add Category/i }));
    await user.type(screen.getByPlaceholderText('Enter category name'), 'Drinks');
    // The dialog's primary button is also labelled "Add Category"; pick the last one.
    const addButtons = screen.getAllByRole('button', { name: /Add Category/i });
    await user.click(addButtons[addButtons.length - 1]);

    await waitFor(() => expect(createMock).toHaveBeenCalled());
    expect(createMock).toHaveBeenCalledWith({ name: 'Drinks' });
    // No colour key in the payload.
    expect(Object.keys(createMock.mock.calls[0][0])).toEqual(['name']);
  });
});
