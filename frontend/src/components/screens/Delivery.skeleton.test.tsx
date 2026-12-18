// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, cleanup, waitFor } from '@testing-library/react';

const getStore = vi.fn();
vi.mock('../../lib/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../lib/api')>();
  return {
    ...actual,
    storesApi: { ...actual.storesApi, get: (id: number) => getStore(id), update: vi.fn() },
  };
});

import { Delivery } from './Delivery';

const STORE = {
  id: 1, name: 'Kiri Brew', slug: 'kiri', currency: 'SGD', fulfilmentMode: 'BOTH', checkoutMode: 'APP_ONLY',
  deliveryFee: null, freeDeliveryThreshold: null, deliveryToBeConfirmedMessage: null,
} as Record<string, unknown>;

beforeEach(() => {
  cleanup();
  getStore.mockReset().mockResolvedValue(STORE);
});

describe('Delivery loading skeleton', () => {
  it('shows nothing then a form skeleton while first loading, never the loading text', async () => {
    getStore.mockReset().mockReturnValue(new Promise(() => {})); // never resolves
    const { container } = render(<Delivery storeId={1} currency="SGD" onSaved={vi.fn()} />);
    expect(container.querySelector('.mo-skeleton')).toBeNull();
    await waitFor(() => expect(container.querySelector('.mo-skeleton')).toBeTruthy());
    expect(screen.queryByText('Loading delivery settings…')).toBeNull();
  });

  it('drops the skeleton once the load settles (an error never leaves it showing)', async () => {
    getStore.mockReset().mockRejectedValue(new Error('nope'));
    const { container } = render(<Delivery storeId={1} currency="SGD" onSaved={vi.fn()} />);
    await waitFor(() => expect(screen.getByText('Delivery')).toBeTruthy());
    expect(container.querySelector('.mo-skeleton')).toBeNull();
  });
});
