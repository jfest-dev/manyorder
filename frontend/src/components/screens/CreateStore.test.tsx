// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, cleanup, waitFor, fireEvent, within, act } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

vi.mock('../../lib/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../lib/api')>();
  return { ...actual, checkStoreSlugAvailable: () => Promise.resolve(true) };
});

import { CreateStore } from './CreateStore';

function renderCreate(onComplete = vi.fn()) {
  render(<CreateStore onComplete={onComplete} onNavigate={vi.fn()} onSignOut={vi.fn()} />);
  return onComplete;
}

beforeEach(() => { cleanup(); try { sessionStorage.clear(); localStorage.clear(); } catch { /* ignore */ } });

describe('CreateStore shared fields', () => {
  it('uses the shared currency label and the six business types (defaults shown)', () => {
    renderCreate();
    // Shared currency label, not the old "Singapore Dollar (SGD)".
    expect(screen.getByText('SGD - Singapore dollar')).toBeTruthy();
    // Business type default (code "food") shows its shared label.
    expect(screen.getByText('Food & Beverage')).toBeTruthy();
    // Shared phone input (country picker + number).
    expect(screen.getByRole('button', { name: /Country Singapore \+65/ })).toBeTruthy();
    expect(screen.getByLabelText('Phone number')).toBeTruthy();
  });

  it('submits the combined phone, business-type code and uppercase currency', async () => {
    const user = userEvent.setup();
    const onComplete = renderCreate();

    // Business name is the first text field.
    await user.type(screen.getAllByRole('textbox')[0], 'Kiri Brew');
    await user.type(screen.getByLabelText('Phone number'), '98887777');
    await user.click(screen.getByRole('button', { name: 'Create store' }));

    await waitFor(() => expect(onComplete).toHaveBeenCalled());
    expect(onComplete).toHaveBeenCalledWith(expect.objectContaining({
      name: 'Kiri Brew', category: 'food', currency: 'SGD', phone: '+6598887777',
    }));
  });
});

describe('CreateStore live preview', () => {
  it('shows the shop fallback name and empty state before anything is typed', () => {
    renderCreate();
    const preview = screen.getByTestId('store-preview');
    expect(within(preview).getByText('My Store')).toBeTruthy(); // the shop view's own empty fallback
    expect(within(preview).getByText('No products yet.')).toBeTruthy();
  });

  it('reflects the business name in the preview as it is typed', () => {
    renderCreate();
    fireEvent.change(screen.getByPlaceholderText('e.g., Noodle House Delights'), { target: { value: 'Demo Cafe' } });
    const preview = screen.getByTestId('store-preview');
    expect(within(preview).getByText('Demo Cafe')).toBeTruthy();
  });

  it('reflects the address in the preview as it is typed', () => {
    renderCreate();
    fireEvent.change(screen.getByPlaceholderText('123 Main Street'), { target: { value: '1 Market St' } });
    const preview = screen.getByTestId('store-preview');
    expect(within(preview).getByText('1 Market St')).toBeTruthy();
  });
});

describe('CreateStore unsaved-changes guard', () => {
  type Guard = (intent: () => void) => boolean;
  function renderWithGuard(onComplete = vi.fn()) {
    let captured: Guard | null = null;
    render(
      <CreateStore
        onComplete={onComplete}
        onNavigate={vi.fn()}
        onSignOut={vi.fn()}
        registerLeaveGuard={(fn) => { captured = fn; }}
      />,
    );
    return { onComplete, getGuard: () => captured as Guard };
  }

  it('allows leaving (returns true, no dialog) when nothing was typed', () => {
    const { getGuard } = renderWithGuard();
    const intent = vi.fn();
    let allowed = false;
    act(() => { allowed = getGuard()(intent); });
    expect(allowed).toBe(true);
    expect(intent).not.toHaveBeenCalled();
    expect(screen.queryByText('Unsaved changes')).toBeNull();
  });

  it('blocks leaving and shows the dialog once a field is changed', async () => {
    const user = userEvent.setup();
    const { getGuard } = renderWithGuard();
    await user.type(screen.getAllByRole('textbox')[0], 'Kiri Brew');
    const intent = vi.fn();
    let allowed = true;
    act(() => { allowed = getGuard()(intent); });
    expect(allowed).toBe(false);
    expect(intent).not.toHaveBeenCalled();
    expect(screen.getByText('Unsaved changes')).toBeTruthy();
  });

  it('Cancel keeps the user on the form and does not run the pending navigation', async () => {
    const user = userEvent.setup();
    const { getGuard } = renderWithGuard();
    await user.type(screen.getAllByRole('textbox')[0], 'Kiri Brew');
    const intent = vi.fn();
    act(() => { getGuard()(intent); });
    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByText('Unsaved changes')).toBeNull();
    expect(intent).not.toHaveBeenCalled();
  });

  it('Discard runs the pending navigation without creating a store', async () => {
    const user = userEvent.setup();
    const onComplete = vi.fn();
    const { getGuard } = renderWithGuard(onComplete);
    await user.type(screen.getAllByRole('textbox')[0], 'Kiri Brew');
    const intent = vi.fn();
    act(() => { getGuard()(intent); });
    await user.click(screen.getByRole('button', { name: 'Discard' }));
    expect(intent).toHaveBeenCalledTimes(1);
    expect(onComplete).not.toHaveBeenCalled();
  });

  it('Save creates the store, then clears the guard', async () => {
    const user = userEvent.setup();
    const onComplete = vi.fn();
    const { getGuard } = renderWithGuard(onComplete);
    await user.type(screen.getAllByRole('textbox')[0], 'Kiri Brew');
    const intent = vi.fn();
    act(() => { getGuard()(intent); });
    await user.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(onComplete).toHaveBeenCalledTimes(1));
    expect(onComplete).toHaveBeenCalledWith(expect.objectContaining({ name: 'Kiri Brew' }));
  });
});
