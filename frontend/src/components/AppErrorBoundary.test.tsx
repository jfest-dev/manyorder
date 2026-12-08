// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest';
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
