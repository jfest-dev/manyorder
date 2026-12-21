// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { mockMatchMedia } from '../test-utils/matchMedia';
import { AppShell } from './AppShell';

// AppShell reads the signed-in user; a verified user keeps the verify-nag hidden.
vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({ user: { userId: 1, fullName: 'Alex', email: 'a@x.com', role: 'MERCHANT', staffStoreId: null, verified: true } }),
}));

const stores = [{ id: '1', name: 'Kiri Brew', slug: 'kiri-brew', color: '#000000' }];

function renderShell() {
  return render(
    <AppShell activeItem="dashboard" onNavigate={() => {}} stores={stores} activeStoreId="1" onStoreChange={() => {}}>
      <div>content</div>
    </AppShell>,
  );
}

beforeEach(() => cleanup());
afterEach(() => cleanup());

describe('AppShell header: phone vs desktop logo', () => {
  it('on phones, hides the ManyOrder logo and puts the store switcher in the header', () => {
    mockMatchMedia(true); // phone
    renderShell();
    // The header logo (img alt="ManyOrder") is gone on phones.
    expect(screen.queryByAltText('ManyOrder')).toBeNull();
    // The store switcher carries the row instead.
    expect(screen.getByRole('button', { name: /Switch store/i })).toBeTruthy();
  });

  it('on desktop, shows the ManyOrder logo and wordmark in the header', () => {
    mockMatchMedia(false); // desktop
    renderShell();
    expect(screen.getByAltText('ManyOrder')).toBeTruthy();
    // The wordmark text is present on desktop.
    expect(screen.getAllByText('ManyOrder').length).toBeGreaterThanOrEqual(1);
  });

  it('Preview store page opens the shop on the current host, not a fixed manyorder.app', async () => {
    mockMatchMedia(false);
    const user = userEvent.setup();
    const openSpy = vi.spyOn(window, 'open').mockReturnValue(null);
    try {
      renderShell();
      await user.click(screen.getByRole('button', { name: 'Preview store page' }));
      expect(openSpy).toHaveBeenCalledWith(`${window.location.origin}/kiri-brew`, '_blank');
    } finally {
      openSpy.mockRestore();
    }
  });

  it('Copy store link shows the "Store link copied" toast', async () => {
    mockMatchMedia(false);
    const user = userEvent.setup();
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', { configurable: true, writable: true, value: { writeText } });
    // The shared copyText helper uses navigator.clipboard only in a secure
    // context (https or localhost), so mark this one secure.
    const secure = Object.getOwnPropertyDescriptor(window, 'isSecureContext');
    Object.defineProperty(window, 'isSecureContext', { configurable: true, value: true });
    try {
      renderShell();
      await user.click(screen.getByRole('button', { name: 'Copy store link' }));
      expect(await screen.findByText('Store link copied')).toBeTruthy();
    } finally {
      // @ts-expect-error - optional at runtime
      delete (navigator as Navigator).clipboard;
      if (secure) Object.defineProperty(window, 'isSecureContext', secure);
    }
  });
});
