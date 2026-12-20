// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, cleanup, act } from '@testing-library/react';

vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({ user: { email: 'o@s.test', verified: true }, logout: vi.fn() }),
}));

import { AppShell } from './AppShell';
import { ConfirmProvider } from './ConfirmDialog';
import { BottomNavVisibilityProvider } from './bottomNavVisibility';

const STORES = [{ id: '1', name: 'Kiri Brew', slug: 'kiri', color: '#000' }];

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

const topBar = () => document.querySelector('.mo-topbar') as HTMLElement;
const bar = () => screen.getByRole('navigation', { name: 'Primary' });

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
  it('collapses the top bar and shrinks the pill on scroll down, restores on scroll up', () => {
    const sc = renderShell();
    expect(topBar().style.height).toBe('56px');
    expect(bar().style.height).toBe('56px');

    scrollTo(sc, 300);
    expect(topBar().style.height).toBe('0px');   // top bar slides away
    expect(bar().style.height).toBe('44px');     // pill shrinks
    expect(bar().style.width).toBe('280px');

    scrollTo(sc, 150);                            // scroll up
    expect(topBar().style.height).toBe('56px');
    expect(bar().style.height).toBe('56px');
  });

  it('stays full while a form field is focused, even after scrolling down', () => {
    const sc = renderShell();
    scrollTo(sc, 300);
    expect(topBar().style.height).toBe('0px');
    act(() => { screen.getByLabelText('search').focus(); });
    expect(topBar().style.height).toBe('56px');  // forced full while typing
    expect(bar().style.height).toBe('56px');
  });

  it('reserves bottom room for the full pill plus its 12px margins and the safe area', () => {
    const sc = renderShell();
    // 56 + 12 + 12 = 80 (the pill height plus its two 12px margins), plus the safe area.
    expect(sc.style.paddingBottom).toBe('calc(80px + env(safe-area-inset-bottom))');
  });
});
