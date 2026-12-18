// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, cleanup, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

const meMock = vi.fn();
const updateMock = vi.fn();
const resendMock = vi.fn();
const refreshMock = vi.fn().mockResolvedValue(undefined);

vi.mock('../../lib/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../lib/api')>();
  return {
    ...actual,
    accountApi: { ...actual.accountApi, me: () => meMock(), updateProfile: (p: unknown) => updateMock(p) },
    authApi: { ...actual.authApi, resendVerification: () => resendMock() },
  };
});

vi.mock('../../context/AuthContext', () => ({
  useAuth: () => ({ refreshUser: refreshMock }),
}));

import { AccountSettings } from './AccountSettings';

beforeEach(() => {
  cleanup();
  meMock.mockReset().mockResolvedValue({
    userId: 1, fullName: 'Mei', email: 'mei@shop.com', role: 'MERCHANT',
    verified: true, phone: '+6591234567', staffStoreId: null,
  });
  updateMock.mockReset().mockImplementation((p: { fullName: string; phone?: string }) =>
    Promise.resolve({ userId: 1, fullName: p.fullName, email: 'mei@shop.com', role: 'MERCHANT', verified: true, phone: p.phone || null, staffStoreId: null }));
  resendMock.mockReset().mockResolvedValue(undefined);
  refreshMock.mockClear();
});

describe('AccountSettings', () => {
  it('shows the account and saves name + phone, refreshing the session', async () => {
    const user = userEvent.setup();
    render(<AccountSettings />);

    // Loaded state: email read-only with the note, verified badge.
    expect(await screen.findByDisplayValue('mei@shop.com')).toBeTruthy();
    expect(screen.getByText("Changing your login email isn't available yet.")).toBeTruthy();
    expect(screen.getByText('Email verified')).toBeTruthy();

    const nameInput = screen.getByPlaceholderText('Your name');
    await user.clear(nameInput);
    await user.type(nameInput, 'Mei Tan');
    await user.click(screen.getByRole('button', { name: 'Save changes' }));

    await waitFor(() => expect(updateMock).toHaveBeenCalledWith({ fullName: 'Mei Tan', phone: '+6591234567' }));
    expect(refreshMock).toHaveBeenCalled(); // name propagates without re-login
    expect(await screen.findByText('Account updated.')).toBeTruthy();
  });

  it('keeps a legacy phone unchanged on save when it is not edited', async () => {
    // A stored phone that does not start with a known country code must be sent
    // back exactly as stored (not rewritten to +65...) when the user edits only
    // the name. The shared PhoneField owns the combined value.
    meMock.mockResolvedValue({
      userId: 1, fullName: 'Mei', email: 'mei@shop.com', role: 'MERCHANT',
      verified: true, phone: '12345', staffStoreId: null,
    });
    const user = userEvent.setup();
    render(<AccountSettings />);

    const nameInput = await screen.findByPlaceholderText('Your name');
    await user.clear(nameInput);
    await user.type(nameInput, 'Mei Tan');
    await user.click(screen.getByRole('button', { name: 'Save changes' }));

    await waitFor(() => expect(updateMock).toHaveBeenCalledWith({ fullName: 'Mei Tan', phone: '12345' }));
  });

  it('offers Resend when the email is not verified', async () => {
    meMock.mockResolvedValue({
      userId: 1, fullName: 'Mei', email: 'mei@shop.com', role: 'MERCHANT',
      verified: false, phone: null, staffStoreId: null,
    });
    const user = userEvent.setup();
    render(<AccountSettings />);

    expect(await screen.findByText('Email not verified')).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Resend' }));
    await waitFor(() => expect(resendMock).toHaveBeenCalled());
    expect(await screen.findByText('Verification email sent')).toBeTruthy();
  });

  it('shows nothing then a form skeleton while first loading, never the loading text', async () => {
    meMock.mockReset().mockReturnValue(new Promise(() => {})); // never resolves
    const { container } = render(<AccountSettings />);
    // No grey flash before the delay.
    expect(container.querySelector('.mo-skeleton')).toBeNull();
    await waitFor(() => expect(container.querySelector('.mo-skeleton')).toBeTruthy());
    expect(screen.queryByText('Loading your account…')).toBeNull();
  });

  it('shows the error state and not the skeleton when the load fails', async () => {
    meMock.mockReset().mockRejectedValue(new Error('nope'));
    const { container } = render(<AccountSettings />);
    expect(await screen.findByText('Could not load your account')).toBeTruthy();
    expect(container.querySelector('.mo-skeleton')).toBeNull();
  });
});
