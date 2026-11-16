// @vitest-environment jsdom
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, cleanup, fireEvent } from '@testing-library/react';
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
  shop({ id: 4, name: 'Deleted Co', ownerName: 'Del', status: 'ARCHIVED' }),
];

beforeEach(() => { cleanup(); mockMatchMedia(false); });

describe('AdminShopsList', () => {
  it('lists non-deleted shops by name, with the count, and opens a shop on click', () => {
    const onOpen = vi.fn();
    render(<AdminShopsList shops={SHOPS} onOpenStore={onOpen} />);
    // Archived shop is excluded; three remain.
    expect(screen.getByText('3 shops')).toBeTruthy();
    expect(screen.queryByText('Deleted Co')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Alpha' }));
    expect(onOpen).toHaveBeenCalledWith(1);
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
    fireEvent.click(screen.getByRole('button', { name: 'Suspended' }));
    expect(screen.getByText('Beta')).toBeTruthy();
    expect(screen.queryByText('Alpha')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Protected' }));
    expect(screen.getByText('Gamma')).toBeTruthy();
    expect(screen.queryByText('Beta')).toBeNull();
  });
});
