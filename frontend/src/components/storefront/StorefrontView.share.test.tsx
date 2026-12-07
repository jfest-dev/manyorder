// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, cleanup, waitFor, fireEvent } from '@testing-library/react';
import { StorefrontView } from './StorefrontView';
import type { StorefrontStore } from './storefrontTypes';

const STORE: StorefrontStore = {
  name: 'Kiri Brew', storeDescription: '', logoUrl: null, themeColor: '#7C3AED',
  currency: 'SGD', phoneNumber: '', address: '', operatingHours: '',
};

// The link the component builds: jsdom's location origin + pathname.
const URL_EXPECTED = window.location.origin + window.location.pathname;

// jsdom exposes navigator.clipboard via a prototype getter, so deleting an own
// property would not hide it. Define the value explicitly (undefined = absent, as
// on an insecure http context) so each step of the chain can be isolated.
function setNav(prop: 'share' | 'clipboard', value: unknown) {
  Object.defineProperty(navigator, prop, { configurable: true, writable: true, value });
}
const origExec = (document as unknown as { execCommand?: unknown }).execCommand;

// fireEvent (not userEvent): userEvent.setup() installs its own navigator.clipboard
// stub, which would shadow the clipboard we define per step.
function clickShare() {
  fireEvent.click(screen.getByRole('button', { name: 'Share shop' }));
}

beforeEach(() => {
  cleanup();
  setNav('share', undefined);
  setNav('clipboard', undefined);
});
afterEach(() => {
  setNav('share', undefined);
  setNav('clipboard', undefined);
  (document as unknown as { execCommand?: unknown }).execCommand = origExec;
  vi.restoreAllMocks();
});

describe('StorefrontView share fallback chain', () => {
  it('step 1: uses the native share sheet first, and does not copy when it is available', async () => {
    const share = vi.fn().mockResolvedValue(undefined);
    const writeText = vi.fn().mockResolvedValue(undefined);
    const exec = vi.fn().mockReturnValue(true);
    setNav('share', share);
    setNav('clipboard', { writeText });
    (document as unknown as { execCommand: unknown }).execCommand = exec;
    render(<StorefrontView store={STORE} products={[]} />);
    await clickShare();
    // Called first, with the shop name and the same link (origin + path).
    await waitFor(() => expect(share).toHaveBeenCalledWith({ title: 'Kiri Brew', url: URL_EXPECTED }));
    // The clipboard copy and the "Copy this link" toast only run when share is absent.
    expect(writeText).not.toHaveBeenCalled();
    expect(exec).not.toHaveBeenCalled();
    expect(screen.queryByText('Copied')).toBeNull();
    expect(screen.queryByText(/Copy this link/)).toBeNull();
  });

  it('a dismissed share sheet is not an error: no copy, no toast', async () => {
    const share = vi.fn().mockRejectedValue(new DOMException('cancelled', 'AbortError'));
    const writeText = vi.fn().mockResolvedValue(undefined);
    setNav('share', share);
    setNav('clipboard', { writeText });
    render(<StorefrontView store={STORE} products={[]} />);
    await clickShare();
    await waitFor(() => expect(share).toHaveBeenCalled());
    expect(writeText).not.toHaveBeenCalled();
    expect(screen.queryByText('Copied')).toBeNull();
    expect(screen.queryByText(/Copy this link/)).toBeNull();
  });

  it('step 2: falls back to the clipboard API and flashes "Copied"', async () => {
    setNav('share', undefined);
    const writeText = vi.fn().mockResolvedValue(undefined);
    setNav('clipboard', { writeText });
    render(<StorefrontView store={STORE} products={[]} />);
    await clickShare();
    await waitFor(() => expect(writeText).toHaveBeenCalledWith(URL_EXPECTED));
    expect(await screen.findByText('Copied')).toBeTruthy();
  });

  it('step 3: falls back to execCommand copy and flashes "Copied"', async () => {
    setNav('share', undefined);
    setNav('clipboard', undefined);
    const exec = vi.fn().mockReturnValue(true);
    (document as unknown as { execCommand: unknown }).execCommand = exec;
    render(<StorefrontView store={STORE} products={[]} />);
    await clickShare();
    await waitFor(() => expect(exec).toHaveBeenCalledWith('copy'));
    expect(await screen.findByText('Copied')).toBeTruthy();
    expect(screen.queryByText(/Copy this link/)).toBeNull();
  });

  it('step 4: last resort shows the link in a toast', async () => {
    setNav('share', undefined);
    setNav('clipboard', undefined);
    (document as unknown as { execCommand: unknown }).execCommand = vi.fn().mockReturnValue(false);
    render(<StorefrontView store={STORE} products={[]} />);
    await clickShare();
    expect(await screen.findByText(`Copy this link: ${URL_EXPECTED}`)).toBeTruthy();
    expect(screen.queryByText('Copied')).toBeNull();
  });
});
