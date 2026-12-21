// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, cleanup, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Home, Settings, Store, Activity } from 'lucide-react';
import { ConfirmProvider } from './ConfirmDialog';

vi.mock('../context/AuthContext', () => ({ useAuth: () => ({ logout: vi.fn() }) }));

import { TabBar, type MoreItemDef } from './TabBar';

const TABS = [
  { key: 'home', screen: 'home', icon: Home, label: 'Home' },
  { key: 'activity', screen: 'activity', icon: Activity, label: 'Activity' },
];

function mount(moreItems: MoreItemDef[]) {
  render(
    <ConfirmProvider>
      <TabBar
        tabs={TABS}
        moreItems={moreItems}
        activeKey="home"
        isScreenActive={() => false}
        onNavigate={vi.fn()}
        resetKey="home"
      />
    </ConfirmProvider>,
  );
}

/** Count the hairline group dividers (a 1px top or bottom border) inside the
 *  sheet, ignoring the sheet panel's own rounded top edge (it has a border
 *  radius; the group dividers are plain square divs). */
function dividerCount(sheet: HTMLElement): number {
  let n = 0;
  sheet.querySelectorAll('*').forEach((node) => {
    const el = node as HTMLElement;
    if (el.style.borderTopLeftRadius) return; // the sheet panel, not a divider
    if (el.style.borderBottom && el.style.borderBottom.startsWith('1px')) n += 1;
    if (el.style.borderTop && el.style.borderTop.startsWith('1px')) n += 1;
  });
  return n;
}

async function openSheet(): Promise<HTMLElement> {
  const user = userEvent.setup();
  await user.click(screen.getByRole('button', { name: 'More menu' }));
  return screen.findByRole('dialog', { name: 'More menu' });
}

beforeEach(() => cleanup());

describe('TabBar More sheet dividers', () => {
  it('draws two dividers when menu rows sit between the logo and Log out (merchant)', async () => {
    mount([
      { screen: 'settings', icon: Settings, label: 'Settings' },
      { screen: 'stores', icon: Store, label: 'All stores' },
    ]);
    const sheet = await openSheet();
    // One line below the logo lockup, one above Log out: exactly one between each pair.
    expect(dividerCount(sheet)).toBe(2);
    expect(within(sheet).getByRole('button', { name: 'Log out' })).toBeTruthy();
  });

  it('draws a single divider when there are no menu rows (admin)', async () => {
    mount([]);
    const sheet = await openSheet();
    // Only the logo lockup line divides the logo from Log out: no stacked double line.
    expect(dividerCount(sheet)).toBe(1);
    expect(within(sheet).getByRole('button', { name: 'Log out' })).toBeTruthy();
    expect(within(sheet).getByAltText('ManyOrder')).toBeTruthy();
  });
});
