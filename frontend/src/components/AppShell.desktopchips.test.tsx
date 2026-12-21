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
        <AppShell activeItem="dashboard" onNavigate={() => {}} stores={STORES} activeStoreId="1" onStoreChange={() => {}}>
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

beforeEach(() => {
  // Desktop: min-width 768 always matches.
  window.matchMedia = ((q: string) => ({
    matches: true, media: q, onchange: null,
    addEventListener: () => {}, removeEventListener: () => {},
    addListener: () => {}, removeListener: () => {}, dispatchEvent: () => false,
  })) as unknown as typeof window.matchMedia;
  vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => { cb(0); return 0; });
  vi.stubGlobal('cancelAnimationFrame', () => {});
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe('AppShell desktop chips', () => {
  it('hides the Preview and Copy chips on scroll down and returns them on scroll up, with no bottom bar', () => {
    const sc = renderShell();
    // No phone pill on desktop.
    expect(screen.queryByRole('navigation', { name: 'Primary' })).toBeNull();
    // Chips shown at rest.
    expect(chipBar().style.transform).toBe('none');
    expect(chipBar().style.opacity).toBe('1');

    scrollTo(sc, 300);
    expect(chipBar().style.transform).toBe('translateY(-60px)');
    expect(chipBar().style.opacity).toBe('0');
    expect(chipBar().hasAttribute('inert')).toBe(true);

    scrollTo(sc, 150);
    expect(chipBar().style.transform).toBe('none');
    expect(chipBar().style.opacity).toBe('1');
  });
});
