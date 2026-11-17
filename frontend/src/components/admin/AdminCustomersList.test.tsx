// @vitest-environment jsdom
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, cleanup, fireEvent, waitFor } from '@testing-library/react';
import { mockMatchMedia } from '../../test-utils/matchMedia';

const customersList = vi.fn();
vi.mock('../../lib/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../lib/api')>();
  return { ...actual, adminApi: { ...actual.adminApi, customersList: (p: unknown) => customersList(p) } };
});

import { AdminCustomersList } from './AdminCustomersList';

const PAGE = {
  content: [{ shopId: 1, shopName: 'Alpha', customerCount: 3 }, { shopId: 2, shopName: 'Beta', customerCount: 1 }],
  totalElements: 2, totalPages: 1, page: 1,
};

beforeEach(() => { cleanup(); mockMatchMedia(false); customersList.mockReset().mockResolvedValue(PAGE); });

describe('AdminCustomersList', () => {
  it('loads shops with their customer counts and no personal data', async () => {
    render(<AdminCustomersList onOpenStore={vi.fn()} />);
    await waitFor(() => expect(screen.getByText('Alpha')).toBeTruthy());
    expect(screen.getByText('3 customers')).toBeTruthy();
    expect(screen.getByText('1 customer')).toBeTruthy();
    expect(screen.getByText('2 shops')).toBeTruthy();
    expect(screen.queryByText(/@/)).toBeNull();
    expect(customersList).toHaveBeenCalledWith(expect.objectContaining({ page: 1, size: 25 }));
  });

  it('searches by shop name server-side', async () => {
    render(<AdminCustomersList onOpenStore={vi.fn()} />);
    await waitFor(() => expect(screen.getByText('Alpha')).toBeTruthy());
    fireEvent.change(screen.getByLabelText('Search shops'), { target: { value: 'alpha' } });
    await waitFor(() => expect(customersList).toHaveBeenCalledWith(expect.objectContaining({ q: 'alpha', page: 1 })));
  });

  it('opens a shop on click', async () => {
    const onOpen = vi.fn();
    render(<AdminCustomersList onOpenStore={onOpen} />);
    await waitFor(() => expect(screen.getByRole('button', { name: 'Beta' })).toBeTruthy());
    fireEvent.click(screen.getByRole('button', { name: 'Beta' }));
    expect(onOpen).toHaveBeenCalledWith(2);
  });
});
