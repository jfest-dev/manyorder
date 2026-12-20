// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, cleanup, waitFor, fireEvent } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ConfirmProvider } from './ConfirmDialog';

const logout = vi.fn();
vi.mock('../context/AuthContext', () => ({ useAuth: () => ({ logout }) }));

import { BottomNav } from './BottomNav';

function mount(props: Partial<React.ComponentProps<typeof BottomNav>> = {}) {
  const onNavigate = vi.fn();
  render(
    <ConfirmProvider>
      <BottomNav activeItem="dashboard" onNavigate={onNavigate} unseenCount={0} {...props} />
    </ConfirmProvider>,
  );
  return { onNavigate };
}

beforeEach(() => { cleanup(); logout.mockReset(); });

describe('BottomNav', () => {
  it('shows the five tabs and marks the active one', () => {
    mount({ activeItem: 'dashboard' });
    for (const name of ['Home', 'Orders', 'Products', 'Customers']) {
      expect(screen.getByRole('button', { name })).toBeTruthy();
    }
    expect(screen.getByRole('button', { name: 'More menu' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Home' }).getAttribute('aria-current')).toBe('page');
  });

  it('navigates when a tab is tapped', async () => {
    const user = userEvent.setup();
    const { onNavigate } = mount();
    await user.click(screen.getByRole('button', { name: 'Products' }));
    expect(onNavigate).toHaveBeenCalledWith('products-all');
  });

  it('shows the new-order count on the Orders tab', () => {
    mount({ unseenCount: 3 });
    expect(screen.getByRole('button', { name: 'Orders, 3 new' })).toBeTruthy();
    expect(screen.getByText('3')).toBeTruthy();
  });

  it('More opens a sheet with the remaining items and Log out, and each navigates', async () => {
    const user = userEvent.setup();
    const { onNavigate } = mount();
    await user.click(screen.getByRole('button', { name: 'More menu' }));

    const sheet = await screen.findByRole('dialog', { name: 'More menu' });
    for (const name of ['Marketing', 'Delivery', 'Categories', 'Settings', 'All stores', 'Log out']) {
      expect(screen.getByRole('button', { name })).toBeTruthy();
    }
    expect(sheet).toBeTruthy();

    await user.click(screen.getByRole('button', { name: 'Categories' }));
    expect(onNavigate).toHaveBeenCalledWith('products-categories');
  });

  it('shows the ManyOrder logo as a non-tappable brand lockup at the top of the More sheet', async () => {
    const user = userEvent.setup();
    mount();
    await user.click(screen.getByRole('button', { name: 'More menu' }));
    await screen.findByRole('dialog', { name: 'More menu' });

    const logo = screen.getByAltText('ManyOrder');
    expect(logo).toBeTruthy();
    expect(screen.getByText('ManyOrder')).toBeTruthy();
    // It is a brand lockup, not a menu row: no button is named "ManyOrder",
    // and the logo is not inside a button (not tappable).
    expect(screen.queryByRole('button', { name: /ManyOrder/i })).toBeNull();
    expect(logo.closest('button')).toBeNull();
  });

  it('Log out asks for confirmation before signing out', async () => {
    const user = userEvent.setup();
    mount();
    await user.click(screen.getByRole('button', { name: 'More menu' }));
    await user.click(screen.getByRole('button', { name: 'Log out' }));

    // The styled confirm appears; confirming calls logout.
    await user.click(await screen.findByRole('button', { name: 'Sign out' }));
    await waitFor(() => expect(logout).toHaveBeenCalled());
  });

  it('marks More as active when on a screen behind it', () => {
    mount({ activeItem: 'settings' });
    expect(screen.getByRole('button', { name: 'More menu' }).getAttribute('aria-current')).toBe('page');
  });

  it('closes the More sheet when the More tab is tapped again', async () => {
    const user = userEvent.setup();
    mount();
    await user.click(screen.getByRole('button', { name: 'More menu' }));
    expect(await screen.findByRole('dialog', { name: 'More menu' })).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'More menu' }));
    expect(screen.queryByRole('dialog', { name: 'More menu' })).toBeNull();
  });

  it('closes the More sheet when it is swiped down', async () => {
    const user = userEvent.setup();
    mount();
    await user.click(screen.getByRole('button', { name: 'More menu' }));
    await screen.findByRole('dialog', { name: 'More menu' });
    const panel = screen.getByText('ManyOrder').closest('div') as HTMLElement;
    fireEvent.touchStart(panel, { touches: [{ clientY: 100 }] });
    fireEvent.touchMove(panel, { touches: [{ clientY: 180 }] }); // dragged down 80px
    expect(screen.queryByRole('dialog', { name: 'More menu' })).toBeNull();
  });

  it('is a glass pill 56 tall with visible labels in the full state', () => {
    mount({ activeItem: 'dashboard' });
    const nav = screen.getByRole('navigation', { name: 'Primary' });
    expect(nav.className).toContain('mo-bottombar'); // glass + motion + solid fallback live here
    expect(nav.style.height).toBe('56px');
    const homeLabel = screen.getByText('Home');
    expect(homeLabel.style.opacity).toBe('1');
  });

  it('compacts to 44 tall with hidden labels, keeping the icons and the badge', () => {
    mount({ activeItem: 'dashboard', compact: true, unseenCount: 3 });
    const nav = screen.getByRole('navigation', { name: 'Primary' });
    expect(nav.style.height).toBe('44px');
    expect(nav.style.width).toBe('280px');
    const homeLabel = screen.getByText('Home');
    expect(homeLabel.style.opacity).toBe('0'); // labels faded away
    expect(homeLabel.style.height).toBe('0px');
    expect(screen.getByText('3')).toBeTruthy(); // the count badge stays
    // Every tab keeps at least a 44px tap width.
    for (const name of ['Home', 'Orders, 3 new', 'Products', 'Customers', 'More menu']) {
      expect(screen.getByRole('button', { name }).style.minWidth).toBe('44px');
    }
  });
});
