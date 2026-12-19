// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

const lookupOrder = vi.fn();
vi.mock('../../lib/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../lib/api')>();
  return {
    ...actual,
    storefrontApi: { ...actual.storefrontApi, lookupOrder: (slug: string, p: unknown) => lookupOrder(slug, p) },
  };
});

import { OrderLookupView } from './OrderLookupView';
import { ApiError } from '../../lib/api';
import type { PublicStoreResponse } from '../../lib/api';

const STORE = { id: 1, name: 'Kiri Brew', slug: 'kiri', currency: 'SGD', phoneNumber: '+6591234567' } as unknown as PublicStoreResponse;
const MESSAGE = "Hmm, we can't find that order";

async function submitLookup() {
  const user = userEvent.setup();
  await user.type(screen.getByPlaceholderText('e.g. 42'), '42');
  await user.type(screen.getByPlaceholderText('8123 4567'), '91234567');
  await user.click(screen.getByRole('button', { name: /Check order/i }));
  return user;
}

beforeEach(() => { cleanup(); lookupOrder.mockReset(); });

describe('OrderLookupView', () => {
  it('uses the check your order wording for the title, intro, labels and button', () => {
    render(<OrderLookupView store={STORE} onBack={() => {}} onBackToShop={() => {}} />);
    expect(screen.getByRole('heading', { name: 'Check your order' })).toBeTruthy();
    expect(screen.getByText('Enter your order number and the phone number you ordered with.')).toBeTruthy();
    expect(screen.getByText('Order number')).toBeTruthy();
    expect(screen.getByText('Phone number')).toBeTruthy();
    expect(screen.getByRole('button', { name: /Check order/i })).toBeTruthy();
  });

  it('shows the friendlier not-found card, a WhatsApp link and Back to shop on a 404', async () => {
    const onBackToShop = vi.fn();
    lookupOrder.mockRejectedValue(new ApiError(404, 'Order not found.'));
    render(<OrderLookupView store={STORE} onBack={() => {}} onBackToShop={onBackToShop} />);

    const user = await submitLookup();
    expect(await screen.findByText(MESSAGE)).toBeTruthy();
    expect(screen.getByText(/Please check your order number and phone number and try again\./)).toBeTruthy();
    // The store has a number, so the WhatsApp link is offered.
    const wa = screen.getByRole('link', { name: 'Message the store on WhatsApp' });
    expect((wa.getAttribute('href') ?? '').startsWith('https://wa.me/6591234567')).toBe(true);

    await user.click(screen.getByRole('button', { name: 'Back to shop' }));
    expect(onBackToShop).toHaveBeenCalled();
  });

  it('omits the WhatsApp sentence when the store has no number', async () => {
    lookupOrder.mockRejectedValue(new ApiError(404, 'Order not found.'));
    render(<OrderLookupView store={{ ...STORE, phoneNumber: null } as unknown as PublicStoreResponse} onBack={() => {}} onBackToShop={() => {}} />);
    await submitLookup();
    expect(await screen.findByText(MESSAGE)).toBeTruthy();
    expect(screen.queryByRole('link', { name: 'Message the store on WhatsApp' })).toBeNull();
  });

  it('shows the same message for a server error (never reveals which detail was wrong)', async () => {
    lookupOrder.mockRejectedValue(new Error('boom'));
    render(<OrderLookupView store={STORE} onBack={() => {}} onBackToShop={() => {}} />);

    await submitLookup();
    expect(await screen.findByText(MESSAGE)).toBeTruthy();
    // No wording that singles out the order number or the phone as the wrong one.
    expect(screen.queryByText(/double-check|number and phone\. Please/i)).toBeNull();
  });
});
