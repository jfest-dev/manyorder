// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, cleanup, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { mockMatchMedia } from '../../test-utils/matchMedia';

const auditLog = vi.fn();
const listMerchants = vi.fn();

vi.mock('../../lib/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../lib/api')>();
  return {
    ...actual,
    adminApi: { ...actual.adminApi, auditLog: (storeId?: number) => auditLog(storeId), listMerchants: () => listMerchants() },
  };
});

import { AdminActivity } from './AdminActivity';

const ENTRIES = Array.from({ length: 25 }, (_, i) => ({
  id: i + 1, actorEmail: 'admin@manyorder.app', action: `ACTION_${i + 1}`,
  targetType: 'PRODUCT', targetId: i + 1, merchantId: 1, detail: null, createdAt: '2026-07-07T09:00:00',
}));

beforeEach(() => {
  cleanup();
  mockMatchMedia(false);
  auditLog.mockReset().mockResolvedValue(ENTRIES);
  listMerchants.mockReset().mockResolvedValue([]);
});

describe('AdminActivity', () => {
  it('pages the feed 20 at a time, newest first', async () => {
    const user = userEvent.setup();
    render(<AdminActivity onOpenStore={vi.fn()} />);

    expect(await screen.findByText('Showing 1 to 20 of 25')).toBeTruthy();
    expect(screen.getByText('Page 1 of 2')).toBeTruthy();
    expect(screen.getByText('ACTION_1')).toBeTruthy();
    expect(screen.queryByText('ACTION_25')).toBeNull();

    await user.click(screen.getByRole('button', { name: 'Next' }));
    expect(await screen.findByText('Showing 21 to 25 of 25')).toBeTruthy();
    expect(screen.getByText('Page 2 of 2')).toBeTruthy();
    expect(screen.getByText('ACTION_25')).toBeTruthy();
    expect(screen.queryByText('ACTION_1')).toBeNull();
  });

  it('shows a store filter and loads the global feed by default (no storeId)', async () => {
    render(<AdminActivity onOpenStore={vi.fn()} />);
    await screen.findByText('Showing 1 to 20 of 25');
    expect(screen.getByLabelText('Filter by store')).toBeTruthy();
    expect(auditLog).toHaveBeenCalledWith(undefined); // default = all stores
  });

  it('line one is the action and the shop (once, clickable); who, when and the email flag follow', async () => {
    const user = userEvent.setup();
    auditLog.mockResolvedValue([
      { id: 1, actorEmail: 'admin@manyorder.app', actorName: 'Dana Admin', action: 'DEACTIVATE_PRODUCT', targetType: 'PRODUCT',
        targetId: 9, merchantId: 5, detail: 'Blurry photo', createdAt: '2026-10-02T09:00:00',
        emailSent: true, storeName: 'Kiri Brew', targetLabel: 'Latte' },
    ]);
    const onOpenStore = vi.fn();
    render(<AdminActivity onOpenStore={onOpenStore} />);

    expect(await screen.findByText('Hid product', { exact: false })).toBeTruthy();
    // The admin's display name is shown, not their email.
    expect(screen.getByText('Dana Admin')).toBeTruthy();
    expect(screen.queryByText('admin@manyorder.app')).toBeNull();
    expect(screen.getByText(/emailed owner/)).toBeTruthy();                   // email flag kept
    await user.click(screen.getByRole('button', { name: 'Kiri Brew' }));      // shop link on line one
    expect(onOpenStore).toHaveBeenCalledWith(5);
    // The raw code is not shown.
    expect(screen.queryByText('DEACTIVATE_PRODUCT')).toBeNull();
  });

  it('shows the owner name for a follow-up on an owner with no shop, and no shop link', async () => {
    auditLog.mockResolvedValue([
      { id: 1, actorEmail: 'admin@manyorder.app', actorName: 'Dana Admin', action: 'CONTACT_WHATSAPP',
        targetType: 'USER', targetId: 51, merchantId: null, detail: 'whatsapp', createdAt: '2026-10-02T09:00:00',
        storeName: null, targetLabel: 'Offer Verify' },
    ]);
    const onOpenStore = vi.fn();
    render(<AdminActivity onOpenStore={onOpenStore} />);

    expect(await screen.findByText('Sent WhatsApp to owner', { exact: false })).toBeTruthy();
    // The owner name stands in for the shop, and there is no clickable store.
    expect(screen.getByText('Offer Verify', { exact: false })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Offer Verify' })).toBeNull();
    // The raw code never reaches the screen, and the "whatsapp" detail marker is not rendered
    // as a stage (the line is just the action and the owner name).
    expect(screen.queryByText('CONTACT_WHATSAPP')).toBeNull();
    expect(screen.getByText('Sent WhatsApp to owner', { exact: false }).textContent).toBe('Sent WhatsApp to owner · Offer Verify');
  });

  it('shows the stage and snooze length in plain words, with the shop link and owner name', async () => {
    auditLog.mockResolvedValue([
      { id: 1, actorEmail: 'admin@manyorder.app', actorName: 'Dana Admin', action: 'FOLLOWUP_SNOOZE',
        targetType: 'MERCHANT', targetId: 5, merchantId: 5, detail: 'orders_waiting 7', createdAt: '2026-10-02T09:00:00',
        storeName: 'Offer Shop', targetLabel: 'Offer Verify' },
    ]);
    const onOpenStore = vi.fn();
    render(<AdminActivity onOpenStore={onOpenStore} />);

    expect(await screen.findByText('Snoozed a follow-up', { exact: false })).toBeTruthy();
    // Shop is a clickable link on line one; the owner name shows too; stage and length are plain words.
    expect(screen.getByRole('button', { name: 'Offer Shop' })).toBeTruthy();
    expect(screen.getByText('Offer Verify')).toBeTruthy();
    expect(screen.getByText('Orders waiting', { exact: false })).toBeTruthy();
    expect(screen.getByText('for 7 days', { exact: false })).toBeTruthy();
    // No raw stage key on screen.
    expect(screen.queryByText('orders_waiting', { exact: false })).toBeNull();
  });

  it('does not repeat the shop id or address', async () => {
    auditLog.mockResolvedValue([
      { id: 1, actorEmail: 'admin@manyorder.app', action: 'SUSPEND_MERCHANT', targetType: 'MERCHANT',
        targetId: 5, merchantId: 5, detail: 'The store is suspended.', createdAt: '2026-10-02T09:00:00', storeName: 'Kiri Brew' },
    ]);
    listMerchants.mockResolvedValue([
      { id: 5, name: 'Kiri Brew', slug: 'kiri-brew', ownerName: 'A', ownerEmail: 'a@x.com',
        status: 'SUSPENDED', currency: 'SGD', createdAt: '2026-01-01T00:00:00Z',
        productCount: 0, orderCount: 0, customerCount: 0 },
    ]);
    render(<AdminActivity onOpenStore={vi.fn()} />);
    expect(await screen.findByRole('button', { name: 'Kiri Brew' })).toBeTruthy();
    // The id, slug and detail are no longer repeated on a second line.
    expect(screen.queryByText('/kiri-brew', { exact: false })).toBeNull();
    expect(screen.queryByText('#5', { exact: false })).toBeNull();
    expect(screen.queryByText('The store is suspended.', { exact: false })).toBeNull();
  });

  it('shows nothing then a list skeleton while first loading, never the loading text', async () => {
    auditLog.mockReset().mockReturnValue(new Promise(() => {})); // never resolves
    const { container } = render(<AdminActivity onOpenStore={vi.fn()} />);
    expect(container.querySelector('.mo-skeleton')).toBeNull();
    await waitFor(() => expect(container.querySelector('.mo-skeleton')).toBeTruthy());
    expect(screen.queryByText('Loading activity…')).toBeNull();
  });
});
