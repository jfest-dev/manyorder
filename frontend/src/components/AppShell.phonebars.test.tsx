// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, cleanup, act, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({ user: { email: 'o@s.test', verified: true }, logout: vi.fn() }),
}));

import { AppShell } from './AppShell';
import { ConfirmProvider } from './ConfirmDialog';
import { BottomNavVisibilityProvider } from './bottomNavVisibility';

const STORES = [
  { id: '1', name: 'Kiri Brew', slug: 'kiri', color: '#000' },
  { id: '2', name: 'Second Shop', slug: 'second', color: '#333' },
];

function renderShell() {
  render(
    <BottomNavVisibilityProvider>
      <ConfirmProvider>
        <AppShell activeItem="orders-all" onNavigate={() => {}} stores={STORES} activeStoreId="1" onStoreChange={() => {}}>
          <input aria-label="search" />
          <div style={{ height: '3000px' }}>tall content</div>
        </AppShell>
      </ConfirmProvider>
    </BottomNavVisibilityProvider>,
  );
  const sc = document.querySelector('[data-app-content]') as HTMLElement;
  Object.defineProperty(sc, 'clientHeight', { configurable: true, value: 600 });
  Object.defineProperty(sc, 'scrollHeight', { configurable: true, value: 3000 });
  return sc;
}

function scrollTo(sc: HTMLElement, top: number) {
  Object.defineProperty(sc, 'scrollTop', { configurable: true, value: top });
  act(() => { sc.dispatchEvent(new Event('scroll')); });
}

const chipBar = () => document.querySelector('.mo-chipbar') as HTMLElement;
const bar = () => screen.getByRole('navigation', { name: 'Primary' });
const chipsHidden = () => chipBar().style.transform !== 'none' && chipBar().style.opacity === '0';

beforeEach(() => {
  // Phone: min-width 768 never matches.
  window.matchMedia = ((q: string) => ({
    matches: false, media: q, onchange: null,
    addEventListener: () => {}, removeEventListener: () => {},
    addListener: () => {}, removeListener: () => {}, dispatchEvent: () => false,
  })) as unknown as typeof window.matchMedia;
  vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => { cb(0); return 0; });
  vi.stubGlobal('cancelAnimationFrame', () => {});
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe('AppShell phone bars', () => {
  it('hides the chips and shrinks the pill on scroll down, and restores both on scroll up', () => {
    const sc = renderShell();
    expect(chipBar().style.position).toBe('sticky');
    expect(chipBar().style.height).toBe('44px');
    expect(chipBar().style.paddingTop).toBe('16px');
    expect(chipBar().style.marginBottom).toBe('16px');
    // At rest both bars are full and the chips are shown.
    expect(chipsHidden()).toBe(false);
    expect(bar().style.height).toBe('56px');

    scrollTo(sc, 300);
    expect(chipsHidden()).toBe(true);                       // chips slide up and fade
    expect(chipBar().style.transform).toBe('translateY(-60px)');
    expect(bar().style.height).toBe('44px');                // pill shrinks
    expect(bar().style.width).toBe('280px');

    scrollTo(sc, 150);                                      // scroll up
    expect(chipsHidden()).toBe(false);
    expect(chipBar().style.transform).toBe('none');
    expect(bar().style.height).toBe('56px');
  });

  it('makes the hidden chip row inert so nothing in it is tappable or focusable', () => {
    const sc = renderShell();
    expect(chipBar().hasAttribute('inert')).toBe(false);
    scrollTo(sc, 300);
    expect(chipBar().hasAttribute('inert')).toBe(true);
    expect(chipBar().getAttribute('aria-hidden')).toBe('true');
    scrollTo(sc, 150);
    expect(chipBar().hasAttribute('inert')).toBe(false);
  });

  it('keeps the chips shown and the pill full while a form field is focused, even after scrolling down', () => {
    const sc = renderShell();
    scrollTo(sc, 300);
    expect(bar().style.height).toBe('44px');
    expect(chipsHidden()).toBe(true);
    act(() => { screen.getByLabelText('search').focus(); });
    expect(bar().style.height).toBe('56px');   // forced full while typing
    expect(chipsHidden()).toBe(false);         // chips come back too
  });

  it('keeps the chips shown while the store switcher menu is open, even scrolled down', async () => {
    const user = userEvent.setup();
    const sc = renderShell();
    await user.click(screen.getByRole('button', { name: /Switch store/ }));
    await screen.findByRole('menu');
    scrollTo(sc, 300);
    // The open menu holds the bars full, so the chips never hide under the scroll.
    await waitFor(() => expect(chipsHidden()).toBe(false));
  });

  it('drives the chip motion from CSS, not an inline transition, so reduced motion can turn it off', () => {
    renderShell();
    // The transition lives on the .mo-chipbar class (disabled under reduced motion
    // in the stylesheet); the component only sets the end state inline.
    expect(chipBar().style.transition).toBe('');
  });

  it('reserves bottom room for the full pill plus its 12px margins and the safe area', () => {
    const sc = renderShell();
    // 56 + 12 + 12 = 80 (the pill height plus its two 12px margins), plus the safe area.
    expect(sc.style.paddingBottom).toBe('calc(80px + env(safe-area-inset-bottom))');
  });
});
