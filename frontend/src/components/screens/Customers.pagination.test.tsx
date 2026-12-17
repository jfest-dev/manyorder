// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

const listMock = vi.fn();
vi.mock('../../lib/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../lib/api')>();
  return {
    ...actual,
    customersApi: {
      list: (...args: unknown[]) => listMock(...args),
      update: vi.fn(), create: vi.fn(), delete: vi.fn(),
    },
  };
});

import { Customers } from './Customers';
import type { CustomerResponse } from '../../lib/api';

const base: CustomerResponse = {
  id: 0, fullName: '', email: '', phoneNumber: '+6590000000',
  createdAt: '2026-01-01T00:00:00Z', ordersCount: 0, totalSpent: 0,
  firstOrderAt: null, lastOrderAt: null, tags: [],
};
const pad = (n: number) => `C${String(n).padStart(2, '0')}`;
const CUSTOMERS = Array.from({ length: 25 }, (_, i) => ({ ...base, id: i + 1, fullName: pad(i + 1) }));

beforeEach(() => {
  cleanup();
  listMock.mockReset().mockResolvedValue(CUSTOMERS);
});

describe('Customers: pagination', () => {
  it('shows 20 to a page through the shared pager and advances with Next', async () => {
    const user = userEvent.setup();
    render(<Customers storeId={1} currency="SGD" />);
    await screen.findByText('C01');

    // Page 1: first twenty only, with the shared Total line and page indicator.
    expect(screen.getByText('C20')).toBeTruthy();
    expect(screen.queryByText('C21')).toBeNull();
    expect(screen.getByText('Page 1 of 2')).toBeTruthy();
    expect(screen.getByText('Total 25 customers')).toBeTruthy();

    // Next: the last five, first page gone.
    await user.click(screen.getByRole('button', { name: 'Next' }));
    expect(screen.getByText('C21')).toBeTruthy();
    expect(screen.getByText('C25')).toBeTruthy();
    expect(screen.queryByText('C01')).toBeNull();
    expect(screen.getByText('Page 2 of 2')).toBeTruthy();
  });
});
