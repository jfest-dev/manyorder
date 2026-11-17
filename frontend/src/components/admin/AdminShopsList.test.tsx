// @vitest-environment jsdom
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, cleanup, fireEvent, within } from '@testing-library/react';
import { mockMatchMedia } from '../../test-utils/matchMedia';
import { AdminShopsList } from './AdminShopsList';
import type { AdminMerchantSummary } from '../../lib/api';

const shop = (over: Partial<AdminMerchantSummary>): AdminMerchantSummary => ({
  id: 1, name: 'Shop', slug: 'shop', ownerName: 'Owner', ownerEmail: 'o@x.com',
  status: 'ACTIVE', currency: 'SGD', createdAt: '2026-01-01T00:00:00',
  productCount: 0, orderCount: 0, customerCount: 0, ordersLast30Days: 0,
  lastOrderAt: null, archivedAt: null, protectedFromDeletion: false, ...over,
});

const SHOPS: AdminMerchantSummary[] = [
  shop({ id: 1, name: 'Alpha', ownerName: 'Ann', status: 'ACTIVE', ordersLast30Days: 5 }),
  shop({ id: 2, name: 'Beta', ownerName: 'Bob', status: 'SUSPENDED' }),
  shop({ id: 3, name: 'Gamma', ownerName: 'Gia', status: 'ACTIVE', protectedFromDeletion: true }),
  shop({ id: 4, name: 'Deleted Co', ownerName: 'Del', status: 'ARCHIVED', archivedAt: '2026-02-01T00:00:00' }),
];

beforeEach(() => { cleanup(); mockMatchMedia(false); });

describe('AdminShopsList', () => {
  it('lists every shop including deleted, by name, with the total, and opens a shop on click', () => {
    const onOpen = vi.fn();
    render(<AdminShopsList shops={SHOPS} onOpenStore={onOpen} />);
    // All four shops are listed, the deleted one included.
    expect(screen.getByText('4 shops')).toBeTruthy();
    expect(screen.getByText('Deleted Co')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Alpha' }));
    expect(onOpen).toHaveBeenCalledWith(1);
  });

  it('chip counts partition the shops so Active + Suspended + Deleted add up to All', () => {
    render(<AdminShopsList shops={SHOPS} onOpenStore={vi.fn()} />);
    // 4 total: 2 active, 1 suspended, 1 deleted; 1 protected (a subset of active).
    expect(screen.getByRole('button', { name: 'All (4)' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Active (2)' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Suspended (1)' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Protected (1)' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Deleted (1)' })).toBeTruthy();
  });

  it('the Deleted chip shows only deleted shops, with the Deleted status', () => {
    render(<AdminShopsList shops={SHOPS} onOpenStore={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Deleted (1)' }));
    expect(screen.getByText('Deleted Co')).toBeTruthy();
    expect(screen.queryByText('Alpha')).toBeNull();
    expect(screen.getByText('1 shop')).toBeTruthy();
    // The status cell reads Deleted.
    const row = screen.getByText('Deleted Co').closest('tr')!;
    expect(within(row).getByText('Deleted')).toBeTruthy();
  });

  it('search filters by shop name or owner', () => {
    render(<AdminShopsList shops={SHOPS} onOpenStore={vi.fn()} />);
    fireEvent.change(screen.getByLabelText('Search shops'), { target: { value: 'bob' } });
    expect(screen.getByText('Beta')).toBeTruthy();
    expect(screen.queryByText('Alpha')).toBeNull();
    expect(screen.getByText('1 shop')).toBeTruthy();
  });

  it('chips filter by status and protected', () => {
    render(<AdminShopsList shops={SHOPS} onOpenStore={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Suspended (1)' }));
    expect(screen.getByText('Beta')).toBeTruthy();
    expect(screen.queryByText('Alpha')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Protected (1)' }));
    expect(screen.getByText('Gamma')).toBeTruthy();
    expect(screen.queryByText('Beta')).toBeNull();
  });

  it('opens on the chip given by initialChip', () => {
    render(<AdminShopsList shops={SHOPS} initialChip="active" onOpenStore={vi.fn()} />);
    expect(screen.getByText('Alpha')).toBeTruthy();
    expect(screen.getByText('Gamma')).toBeTruthy();
    expect(screen.queryByText('Deleted Co')).toBeNull();
  });
});
