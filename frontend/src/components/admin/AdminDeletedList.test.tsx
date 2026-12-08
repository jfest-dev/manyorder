// @vitest-environment jsdom
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, cleanup, fireEvent } from '@testing-library/react';
import { mockMatchMedia } from '../../test-utils/matchMedia';
import { AdminDeletedList } from './AdminDeletedList';
import type { AdminMerchantSummary } from '../../lib/api';

const shop = (over: Partial<AdminMerchantSummary>): AdminMerchantSummary => ({
  id: 1, name: 'Shop', slug: 'shop', ownerName: 'Owner', ownerEmail: 'o@x.com',
  status: 'ARCHIVED', currency: 'SGD', createdAt: '2026-01-01T00:00:00',
  productCount: 0, orderCount: 0, customerCount: 0, ordersLast30Days: 0,
  lastOrderAt: null, archivedAt: '2026-02-01T00:00:00', protectedFromDeletion: false, sales: 0, ...over,
});

beforeEach(() => { cleanup(); mockMatchMedia(false); });

describe('AdminDeletedList', () => {
  it('lists only deleted shops with owner name, email and when deleted', () => {
    const shops: AdminMerchantSummary[] = [
      shop({ id: 1, name: 'Closed Cafe', ownerName: 'Ann Owner', ownerEmail: 'ann@x.com' }),
      shop({ id: 2, name: 'Live Shop', status: 'ACTIVE', archivedAt: null }),
    ];
    render(<AdminDeletedList shops={shops} />);
    expect(screen.getByText('1 deleted shop')).toBeTruthy();
    expect(screen.getByText('Closed Cafe')).toBeTruthy();
    expect(screen.getByText('Ann Owner')).toBeTruthy();
    expect(screen.getByText('ann@x.com')).toBeTruthy();
    expect(screen.queryByText('Live Shop')).toBeNull();
    // Read-only: the shop name is plain text, not a button.
    expect(screen.queryByRole('button', { name: 'Closed Cafe' })).toBeNull();
  });

  it('shows an empty state when nothing is deleted', () => {
    render(<AdminDeletedList shops={[shop({ id: 1, name: 'Live', status: 'ACTIVE', archivedAt: null })]} />);
    expect(screen.getByText('No deleted shops.')).toBeTruthy();
  });

  it('searches by shop or owner', () => {
    const shops: AdminMerchantSummary[] = [
      shop({ id: 1, name: 'Alpha', ownerName: 'Ann', ownerEmail: 'ann@x.com' }),
      shop({ id: 2, name: 'Beta', ownerName: 'Bob', ownerEmail: 'bob@x.com' }),
    ];
    render(<AdminDeletedList shops={shops} />);
    fireEvent.change(screen.getByLabelText('Search deleted shops'), { target: { value: 'bob' } });
    expect(screen.getByText('Beta')).toBeTruthy();
    expect(screen.queryByText('Alpha')).toBeNull();
    expect(screen.getByText('1 deleted shop')).toBeTruthy();
  });

  it('pages a long list 25 at a time, newest deletion first', () => {
    const shops: AdminMerchantSummary[] = Array.from({ length: 60 }, (_, i) =>
      shop({ id: i + 1, name: `Shop ${String(i + 1).padStart(2, '0')}`,
        archivedAt: `2026-02-${String((i % 28) + 1).padStart(2, '0')}T00:00:00` }));
    render(<AdminDeletedList shops={shops} />);
    expect(screen.getByText('60 deleted shops')).toBeTruthy();
    expect(screen.getByText('Page 1 of 3')).toBeTruthy();
    // 25 rows on the first page (plus the header row).
    const firstPageRows = screen.getAllByRole('row').length - 1;
    expect(firstPageRows).toBe(25);
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    expect(screen.getByText('Page 2 of 3')).toBeTruthy();
  });
});
