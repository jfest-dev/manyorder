// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, cleanup, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { mockMatchMedia } from '../../test-utils/matchMedia';

const ownersList = vi.fn();
vi.mock('../../lib/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../lib/api')>();
  return { ...actual, adminApi: { ...actual.adminApi, ownersList: (p?: unknown) => ownersList(p) } };
});

import { AdminOwnersList } from './AdminOwnersList';

const OWNER = {
  userId: 1, name: 'Ann Lee', email: 'ann@x.com', shopCount: 2, signedUpAt: '2026-08-02T05:00:00Z',
};

beforeEach(() => {
  cleanup();
  mockMatchMedia(false);
  ownersList.mockReset().mockResolvedValue({ content: [OWNER], totalElements: 1, totalPages: 1, page: 1 });
});

describe('AdminOwnersList', () => {
  it('lists merchant accounts with name, email, shop count and signup date, and no phone', async () => {
    render(<AdminOwnersList />);
    expect(await screen.findByText('Ann Lee')).toBeTruthy();
    expect(screen.getByText('ann@x.com')).toBeTruthy();
    expect(screen.getByRole('cell', { name: '2' })).toBeTruthy(); // shop count
    // Account-level only: no phone number anywhere in the list.
    expect(screen.queryByText(/\+?\d{7,}/)).toBeNull();
    expect(screen.getByText('1 owner')).toBeTruthy();
  });

  it('searches the server by name or email, from the first page', async () => {
    const user = userEvent.setup();
    render(<AdminOwnersList />);
    await screen.findByText('Ann Lee');
    await user.type(screen.getByLabelText('Search owners'), 'ann');
    await waitFor(() => expect(ownersList).toHaveBeenCalledWith(expect.objectContaining({ q: 'ann', page: 1 })));
  });

  it('shows nothing then the table skeleton while first loading, never the loading text', async () => {
    ownersList.mockReset().mockReturnValue(new Promise(() => {})); // never resolves
    const { container } = render(<AdminOwnersList />);
    expect(container.querySelector('.mo-skeleton')).toBeNull();
    await waitFor(() => expect(container.querySelectorAll('.mo-table tbody tr').length).toBe(5));
    expect(screen.queryByText('Loading…')).toBeNull();
  });
});
