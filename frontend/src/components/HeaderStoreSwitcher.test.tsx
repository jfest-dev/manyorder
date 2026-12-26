// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, cleanup, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { HeaderStoreSwitcher } from './HeaderStoreSwitcher';

const STORES = [
  { id: '1', name: 'Kiri Brew', color: '#000000' },
  { id: '2', name: 'Second Shop', color: '#112233' },
];
const THREE = [...STORES, { id: '3', name: 'Third Shop', color: '#223344' }];

beforeEach(() => cleanup());
afterEach(() => cleanup());

/** Open the menu and return it. */
async function openMenu(user: ReturnType<typeof userEvent.setup>) {
  await user.click(screen.getByRole('button', { name: /Switch store/i }));
  return screen.getByRole('menu');
}

describe('HeaderStoreSwitcher (the floating chip switcher)', () => {
  it('opens its menu on tap and lets another store be chosen (the menu is not clipped)', async () => {
    const user = userEvent.setup();
    const onStoreChange = vi.fn();
    render(
      <HeaderStoreSwitcher stores={STORES} activeStoreId="1" onStoreChange={onStoreChange} />,
    );

    const trigger = screen.getByRole('button', { name: /Switch store/i });
    // The trigger is a chip and its container never clips the menu (no overflow:hidden).
    const root = trigger.parentElement as HTMLElement;
    expect(root.style.overflow).not.toBe('hidden');

    expect(screen.queryByRole('menu')).toBeNull();
    await user.click(trigger);

    const menu = screen.getByRole('menu');
    expect(menu).toBeTruthy();
    // The menu floats above the bottom bar (z-index above it).
    expect(Number(menu.style.zIndex)).toBeGreaterThan(80);

    await user.click(within(menu).getByRole('menuitemradio', { name: /Second Shop/i }));
    expect(onStoreChange).toHaveBeenCalledWith('2');
  });

  it('shows the red dot when another store has orders waiting', () => {
    render(
      <HeaderStoreSwitcher stores={STORES} activeStoreId="1" onStoreChange={() => {}} unseenCounts={{ '2': 3 }} />,
    );
    expect(screen.getByLabelText('Another store has new orders')).toBeTruthy();
  });

  it('hides the red dot when no other store has orders waiting', () => {
    render(
      <HeaderStoreSwitcher stores={STORES} activeStoreId="1" onStoreChange={() => {}} unseenCounts={{ '1': 5 }} />,
    );
    expect(screen.queryByLabelText('Another store has new orders')).toBeNull();
  });
});

describe('HeaderStoreSwitcher: Add a store row', () => {
  it('shows the Add a store row for an owner under the store limit', async () => {
    const user = userEvent.setup();
    render(
      <HeaderStoreSwitcher stores={STORES} activeStoreId="1" onStoreChange={() => {}}
        isOwner storeLimit={3} onAddStore={() => {}} />,
    );
    const menu = await openMenu(user);
    expect(within(menu).getByRole('menuitem', { name: 'Add a store' })).toBeTruthy();
  });

  it('hides the Add a store row for a staff account', async () => {
    const user = userEvent.setup();
    render(
      <HeaderStoreSwitcher stores={STORES} activeStoreId="1" onStoreChange={() => {}}
        isOwner={false} storeLimit={3} onAddStore={() => {}} />,
    );
    const menu = await openMenu(user);
    expect(within(menu).queryByRole('menuitem', { name: 'Add a store' })).toBeNull();
  });

  it('hides the Add a store row at the store limit', async () => {
    const user = userEvent.setup();
    render(
      <HeaderStoreSwitcher stores={THREE} activeStoreId="1" onStoreChange={() => {}}
        isOwner storeLimit={3} onAddStore={() => {}} />,
    );
    const menu = await openMenu(user);
    expect(within(menu).queryByRole('menuitem', { name: 'Add a store' })).toBeNull();
  });

  it('closes the dropdown and triggers create when the row is tapped', async () => {
    const user = userEvent.setup();
    const onAddStore = vi.fn();
    render(
      <HeaderStoreSwitcher stores={STORES} activeStoreId="1" onStoreChange={() => {}}
        isOwner storeLimit={3} onAddStore={onAddStore} />,
    );
    const menu = await openMenu(user);
    await user.click(within(menu).getByRole('menuitem', { name: 'Add a store' }));
    expect(onAddStore).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('menu')).toBeNull();
  });
});
