// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, cleanup, fireEvent, waitFor } from '@testing-library/react';

const remindOwner = vi.fn();
const remindSignup = vi.fn();
vi.mock('../../lib/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../lib/api')>();
  return { ...actual, adminApi: { ...actual.adminApi,
    remindOwner: (id: number, body: unknown) => remindOwner(id, body),
    remindSignup: (id: number, body: unknown) => remindSignup(id, body) } };
});

import { NeedsAction } from './AdminDashboard';
import type { AdminDashboardActionItem } from '../../lib/api';

const base = { ownerEmailVerified: null as boolean | null, lastRemindedAt: null as string | null };
const withOwner: AdminDashboardActionItem = {
  kind: 'store_no_products', name: 'Kiri Brew', storeId: 5, userId: null,
  ownerEmail: 'owner@kiri.test', ownerPhone: '+65 9123 4567', ...base,
};

beforeEach(() => { cleanup(); remindOwner.mockReset(); remindSignup.mockReset(); });
afterEach(() => { vi.restoreAllMocks(); });

describe('NeedsAction reminder buttons', () => {
  it('shows Email and WhatsApp reminder buttons for a shop with no products', () => {
    render(<NeedsAction items={[withOwner]} onOpenStore={vi.fn()} />);
    expect(screen.getByRole('button', { name: 'Email reminder' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'WhatsApp reminder' })).toBeTruthy();
  });

  it('WhatsApp reminder opens wa.me to the owner, with no server call', () => {
    const open = vi.spyOn(window, 'open').mockReturnValue({} as Window);
    render(<NeedsAction items={[withOwner]} onOpenStore={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: 'WhatsApp reminder' }));
    expect(open).toHaveBeenCalledTimes(1);
    expect((open.mock.calls[0][0] as string).startsWith('https://wa.me/6591234567?text=')).toBe(true);
    expect(remindOwner).not.toHaveBeenCalled();
  });

  it('Email reminder opens a preview; Send calls remindOwner with the edited text', async () => {
    remindOwner.mockResolvedValue({ emailSent: true, remindedAt: new Date().toISOString() });
    render(<NeedsAction items={[withOwner]} onOpenStore={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Email reminder' }));
    expect(screen.getByRole('dialog')).toBeTruthy();
    expect(remindOwner).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));
    expect(remindOwner).toHaveBeenCalledWith(5, expect.objectContaining({ subject: expect.any(String), message: expect.any(String) }));
    await waitFor(() => expect(screen.getByText(/Reminder emailed\./)).toBeTruthy());
  });

  it('Cancel in the preview sends nothing', () => {
    render(<NeedsAction items={[withOwner]} onOpenStore={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Email reminder' }));
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(remindOwner).not.toHaveBeenCalled();
  });

  it('shows the rate-limit message when the server refuses', async () => {
    const { ApiError } = await import('../../lib/api');
    remindOwner.mockRejectedValue(new ApiError(429, 'This owner was already reminded in the last 3 days.'));
    render(<NeedsAction items={[withOwner]} onOpenStore={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Email reminder' }));
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));
    await waitFor(() => expect(screen.getByText(/already reminded in the last 3 days/)).toBeTruthy());
  });

  it('a no-orders-in-7-days row is information only (no reminder buttons)', () => {
    const noOrders: AdminDashboardActionItem = { kind: 'store_no_recent_orders', name: 'Quiet Cafe', storeId: 8, userId: null,
      ownerEmail: 'owner@quiet.test', ownerPhone: '+65 9000 0000', ...base };
    render(<NeedsAction items={[noOrders]} onOpenStore={vi.fn()} />);
    expect(screen.getByText('no orders in 7 days')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Email reminder' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'WhatsApp reminder' })).toBeNull();
  });

  it('shows "Reminded N days ago" from the audit timestamp', () => {
    const threeDaysAgo = new Date(Date.now() - 3 * 86400000).toISOString();
    render(<NeedsAction items={[{ ...withOwner, lastRemindedAt: threeDaysAgo }]} onOpenStore={vi.fn()} />);
    expect(screen.getByText('Reminded 3 days ago')).toBeTruthy();
  });

  it('combines a shop\'s problems into one row with a tag each (never the same shop twice)', () => {
    const items: AdminDashboardActionItem[] = [
      { kind: 'store_no_recent_orders', name: 'Kiri Brew', storeId: 5, userId: null, ownerEmail: null, ownerPhone: null, ...base },
      { kind: 'order_waiting', name: 'Kiri Brew', storeId: 5, userId: null, ownerEmail: null, ownerPhone: null, ...base },
      { kind: 'order_waiting', name: 'Kiri Brew', storeId: 5, userId: null, ownerEmail: null, ownerPhone: null, ...base },
    ];
    render(<NeedsAction items={items} onOpenStore={vi.fn()} />);
    expect(screen.getAllByText('Kiri Brew').length).toBe(1);
    expect(screen.getByText('no orders in 7 days')).toBeTruthy();
    expect(screen.getByText('2 waiting')).toBeTruthy();
  });

  it('shows the top 5 rows with a Show all link, then all of them', () => {
    const items: AdminDashboardActionItem[] = Array.from({ length: 7 }, (_, i) => ({
      kind: 'store_no_products', name: `Shop ${i + 1}`, storeId: i + 1, userId: null, ownerEmail: null, ownerPhone: null, ...base }));
    render(<NeedsAction items={items} onOpenStore={vi.fn()} />);
    expect(screen.getByText('Shop 5')).toBeTruthy();
    expect(screen.queryByText('Shop 6')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /Show all \(7\)/ }));
    expect(screen.getByText('Shop 7')).toBeTruthy();
  });
});

describe('NeedsAction people (signed up, no shop)', () => {
  const verified: AdminDashboardActionItem = { kind: 'signed_up_no_store', name: 'Pat', storeId: null, userId: 9,
    ownerEmail: 'pat@example.com', ownerPhone: null, ownerEmailVerified: true, lastRemindedAt: null };
  const unverified: AdminDashboardActionItem = { kind: 'signed_up_no_store', name: 'Sam', storeId: null, userId: 10,
    ownerEmail: 'sam@example.com', ownerPhone: null, ownerEmailVerified: false, lastRemindedAt: null };

  it('shows the email with a Copy button, and an Email reminder only when verified', () => {
    render(<NeedsAction items={[verified]} onOpenStore={vi.fn()} />);
    expect(screen.getByText('pat@example.com')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Copy' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Email reminder' })).toBeTruthy();
  });

  it('never offers an email reminder for an unverified address', () => {
    render(<NeedsAction items={[unverified]} onOpenStore={vi.fn()} />);
    expect(screen.getByText('sam@example.com')).toBeTruthy();
    expect(screen.getByText('Email not verified')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Email reminder' })).toBeNull();
  });

  it('the verified person\'s Email reminder calls remindSignup (not remindOwner)', async () => {
    remindSignup.mockResolvedValue({ emailSent: true, remindedAt: new Date().toISOString() });
    render(<NeedsAction items={[verified]} onOpenStore={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Email reminder' }));
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));
    expect(remindSignup).toHaveBeenCalledWith(9, expect.objectContaining({ subject: expect.any(String), message: expect.any(String) }));
    expect(remindOwner).not.toHaveBeenCalled();
  });
});

describe('NeedsAction category chips', () => {
  const items: AdminDashboardActionItem[] = [
    { kind: 'signed_up_no_store', name: 'Pat', storeId: null, userId: 1, ownerEmail: 'p@x.com', ownerPhone: null, ownerEmailVerified: true, lastRemindedAt: null },
    { kind: 'store_no_products', name: 'Alpha', storeId: 2, userId: null, ownerEmail: null, ownerPhone: null, ...base },
    { kind: 'store_no_recent_orders', name: 'Beta', storeId: 3, userId: null, ownerEmail: null, ownerPhone: null, ...base },
    { kind: 'order_waiting', name: 'Gamma', storeId: 4, userId: null, ownerEmail: null, ownerPhone: null, ...base },
  ];

  it('shows chips with counts and filters to the chosen category', () => {
    render(<NeedsAction items={items} onOpenStore={vi.fn()} />);
    expect(screen.getByRole('button', { name: 'All (4)' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'No shop (1)' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'No products (1)' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Waiting (1)' })).toBeTruthy();
    // Filter to No products: only Alpha shows.
    fireEvent.click(screen.getByRole('button', { name: 'No products (1)' }));
    expect(screen.getByText('Alpha')).toBeTruthy();
    expect(screen.queryByText('Gamma')).toBeNull();
  });
});
