// @vitest-environment jsdom
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, cleanup, fireEvent, waitFor, within } from '@testing-library/react';
import { mockMatchMedia } from '../../test-utils/matchMedia';

const ordersList = vi.fn();
vi.mock('../../lib/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../lib/api')>();
  return { ...actual, adminApi: { ...actual.adminApi, ordersList: (p: unknown) => ordersList(p) } };
});

import { AdminOrdersList } from './AdminOrdersList';

const PAGE1 = {
  content: [
    { id: 200, shopId: 9, shopName: 'Zed Cafe', at: '2026-07-07T17:11:00', amount: 30, currency: 'SGD', status: 'CONFIRMED' },
    { id: 199, shopId: 8, shopName: 'Able Diner', at: '2026-07-07T16:00:00', amount: 12, currency: 'SGD', status: 'PENDING' },
  ],
  totalElements: 60, totalPages: 3, page: 1,
  statusCounts: { PENDING: 10, CONFIRMED: 5, PREPARING: 0, READY: 0, OUT_FOR_DELIVERY: 0, DELIVERED: 0, COMPLETED: 40, CANCELLED: 5 },
};

beforeEach(() => { cleanup(); mockMatchMedia(false); ordersList.mockReset().mockResolvedValue(PAGE1); });

describe('AdminOrdersList', () => {
  it('loads the first page from the server, newest first, with the total count', async () => {
    render(<AdminOrdersList range="30d" from="" to="" onOpenStore={vi.fn()} />);
    await waitFor(() => expect(screen.getByText('#200')).toBeTruthy());
    expect(screen.getByText('60 orders')).toBeTruthy();
    expect(screen.getByText('Zed Cafe')).toBeTruthy();
    expect(screen.getByText('Page 1 of 3')).toBeTruthy();
    // The server was asked for the shared range and page size 25.
    expect(ordersList).toHaveBeenCalledWith(expect.objectContaining({ range: '30d', page: 1, size: 25 }));
  });

  it('passes the search term and a checked status to the server and resets to page 1', async () => {
    render(<AdminOrdersList range="30d" from="" to="" onOpenStore={vi.fn()} />);
    await waitFor(() => expect(screen.getByText('#200')).toBeTruthy());

    fireEvent.change(screen.getByLabelText('Search orders'), { target: { value: 'zed' } });
    await waitFor(() => expect(ordersList).toHaveBeenCalledWith(expect.objectContaining({ q: 'zed', page: 1 })));

    // The styled Status button opens a menu of checkable statuses with their counts.
    fireEvent.click(screen.getByRole('button', { name: /Order status/ }));
    const menu = screen.getByRole('dialog', { name: 'Order status' });
    expect(within(menu).getByRole('button', { name: 'Confirmed (5)' })).toBeTruthy();
    fireEvent.click(within(menu).getByRole('button', { name: /^Confirmed/ }));
    await waitFor(() => expect(ordersList).toHaveBeenCalledWith(expect.objectContaining({ status: 'CONFIRMED', page: 1 })));
  });

  it('checks several statuses and sends them together', async () => {
    render(<AdminOrdersList range="30d" from="" to="" onOpenStore={vi.fn()} />);
    await waitFor(() => expect(screen.getByText('#200')).toBeTruthy());

    fireEvent.click(screen.getByRole('button', { name: /Order status/ }));
    const menu = screen.getByRole('dialog', { name: 'Order status' });
    fireEvent.click(within(menu).getByRole('button', { name: /^Pending/ }));
    fireEvent.click(within(menu).getByRole('button', { name: /^Confirmed/ }));
    await waitFor(() => expect(ordersList).toHaveBeenCalledWith(expect.objectContaining({ status: 'PENDING,CONFIRMED' })));

    // Clear resets to any status.
    fireEvent.click(within(menu).getByRole('button', { name: 'Clear' }));
    await waitFor(() => expect(ordersList).toHaveBeenCalledWith(expect.objectContaining({ status: undefined })));
  });

  it('opens the status filter as a bottom sheet on phones', async () => {
    mockMatchMedia(true);
    render(<AdminOrdersList range="30d" from="" to="" onOpenStore={vi.fn()} />);
    await screen.findByText('60 orders');

    fireEvent.click(screen.getByRole('button', { name: /Order status/ }));
    const sheet = screen.getByRole('dialog', { name: 'Order status' });
    expect(sheet.getAttribute('aria-modal')).toBe('true');
    fireEvent.click(within(sheet).getByRole('button', { name: /^Pending/ }));
    await waitFor(() => expect(ordersList).toHaveBeenCalledWith(expect.objectContaining({ status: 'PENDING', page: 1 })));
  });

  it('pages forward through the server pages', async () => {
    render(<AdminOrdersList range="30d" from="" to="" onOpenStore={vi.fn()} />);
    await waitFor(() => expect(screen.getByText('#200')).toBeTruthy());
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    await waitFor(() => expect(ordersList).toHaveBeenCalledWith(expect.objectContaining({ page: 2 })));
  });

  it('opens the shop when a row is clicked', async () => {
    const onOpen = vi.fn();
    render(<AdminOrdersList range="30d" from="" to="" onOpenStore={onOpen} />);
    await waitFor(() => expect(screen.getByText('Zed Cafe')).toBeTruthy());
    fireEvent.click(screen.getByText('Zed Cafe').closest('tr')!);
    expect(onOpen).toHaveBeenCalledWith(9);
  });

  it('shows nothing then the table skeleton while first loading, never the loading text', async () => {
    ordersList.mockReset().mockReturnValue(new Promise(() => {})); // never resolves
    const { container } = render(<AdminOrdersList range="30d" from="" to="" onOpenStore={vi.fn()} />);
    expect(container.querySelector('.mo-skeleton')).toBeNull();
    await waitFor(() => expect(container.querySelectorAll('.mo-table tbody tr').length).toBe(5));
    expect(screen.queryByText('Loading…')).toBeNull();
  });
});
