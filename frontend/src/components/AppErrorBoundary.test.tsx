// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { AppErrorBoundary } from './AppErrorBoundary';

// A child that always throws on render, to drive the boundary into its error state.
function Boom(): never {
  throw new Error('boom');
}

afterEach(() => cleanup());

describe('AppErrorBoundary', () => {
  it('renders its children normally when nothing throws', () => {
    render(<AppErrorBoundary><div>All good</div></AppErrorBoundary>);
    expect(screen.getByText('All good')).toBeTruthy();
    expect(screen.queryByText('Something went wrong')).toBeNull();
  });

  it('shows a short message with a Reload button instead of a blank page when a child throws', () => {
    // React logs the caught error; silence it so the test output stays clean.
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    render(<AppErrorBoundary><Boom /></AppErrorBoundary>);
    expect(screen.getByText('Something went wrong')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Reload' })).toBeTruthy();
    spy.mockRestore();
  });

  it('Reload runs the reload handler', async () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const onReload = vi.fn();
    render(<AppErrorBoundary onReload={onReload}><Boom /></AppErrorBoundary>);
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'Reload' }));
    expect(onReload).toHaveBeenCalledTimes(1);
    spy.mockRestore();
  });
});

// A child that throws a specific message, to drive chunk vs non-chunk handling.
function ThrowMessage({ message }: { message: string }): never {
  throw new Error(message);
}

describe('AppErrorBoundary chunk load errors', () => {
  let consoleSpy: ReturnType<typeof vi.spyOn>;
  beforeEach(() => {
    try { sessionStorage.clear(); } catch { /* ignore */ }
    consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
  });
  afterEach(() => { consoleSpy.mockRestore(); });

  it('reloads once on a failed dynamic import, showing a calm placeholder, not the error card', () => {
    const onReload = vi.fn();
    render(
      <AppErrorBoundary onReload={onReload}>
        <ThrowMessage message="Failed to fetch dynamically imported module https://x/assets/AdminApp-OLD.js" />
      </AppErrorBoundary>,
    );
    expect(onReload).toHaveBeenCalledTimes(1);
    expect(screen.queryByText('Something went wrong')).toBeNull();
    expect(screen.getByText('Loading…')).toBeTruthy();
  });

  it('does not reload a second time within the window; it shows the error screen', () => {
    const onReload = vi.fn();
    // First chunk error consumes the single allowed reload.
    const { unmount } = render(
      <AppErrorBoundary onReload={onReload}>
        <ThrowMessage message="error loading dynamically imported module /assets/a.js" />
      </AppErrorBoundary>,
    );
    expect(onReload).toHaveBeenCalledTimes(1);
    unmount();
    // A second chunk error right after must not reload again; it shows the error card.
    render(
      <AppErrorBoundary onReload={onReload}>
        <ThrowMessage message="Importing a module script failed." />
      </AppErrorBoundary>,
    );
    expect(onReload).toHaveBeenCalledTimes(1);
    expect(screen.getByText('Something went wrong')).toBeTruthy();
  });

  it('shows the normal error screen for a non-chunk error, without reloading', () => {
    const onReload = vi.fn();
    render(
      <AppErrorBoundary onReload={onReload}>
        <ThrowMessage message="Cannot read properties of undefined (reading 'x')" />
      </AppErrorBoundary>,
    );
    expect(onReload).not.toHaveBeenCalled();
    expect(screen.getByText('Something went wrong')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Reload' })).toBeTruthy();
  });
});
