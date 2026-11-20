// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, cleanup, waitFor, fireEvent, within } from '@testing-library/react';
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
