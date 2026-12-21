// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, cleanup, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { HeaderStoreSwitcher } from './HeaderStoreSwitcher';

const STORES = [
  { id: '1', name: 'Kiri Brew', color: '#000000' },
  { id: '2', name: 'Second Shop', color: '#112233' },
];

beforeEach(() => cleanup());
afterEach(() => cleanup());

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
