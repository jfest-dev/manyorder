// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

// Short, phone-friendly search placeholders. On a narrow phone (320 to 390 px) the long
// "Search by ..." phrases were cut off; each is now a short "Search X" phrase, and the
// same short wording shows on desktop.

const ordersList = vi.fn();
const productsList = vi.fn();
const storesGet = vi.fn();
const customersList = vi.fn();
const searchMerchants = vi.fn();
const businessTypes = vi.fn();

vi.mock('../../lib/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../lib/api')>();
  return {
    ...actual,
    ordersApi: { ...actual.ordersApi, list: () => ordersList() },
    productsApi: { ...actual.productsApi, list: () => productsList() },
    storesApi: { ...actual.storesApi, get: () => storesGet() },
    customersApi: { ...actual.customersApi, list: () => customersList() },
    adminApi: { ...actual.adminApi, searchMerchants: () => searchMerchants(), businessTypes: () => businessTypes() },
  };
});

import { Orders } from './Orders';
import { ProductsList } from './ProductsList';
import { Customers } from './Customers';
import { MerchantsList } from '../admin/MerchantsList';
import type { Store } from '../../App';

const STORE = { id: '1', name: 'Kiri Brew', slug: 'kiri', color: '#000', currency: 'SGD' } as Store;

beforeEach(() => {
  cleanup();
  ordersList.mockReset().mockResolvedValue([]);
  productsList.mockReset().mockResolvedValue([]);
  storesGet.mockReset().mockResolvedValue({ itemNotesEnabled: false });
  customersList.mockReset().mockResolvedValue([]);
  searchMerchants.mockReset().mockResolvedValue({ content: [], totalElements: 0, totalPages: 1, page: 1 });
  businessTypes.mockReset().mockResolvedValue([]);
  window.matchMedia = ((q: string) => ({
    matches: false, media: q, onchange: null,
    addEventListener: () => {}, removeEventListener: () => {},
    addListener: () => {}, removeListener: () => {}, dispatchEvent: () => false,
  } as unknown as MediaQueryList));
});

const SHORT = /^Search \w[\w ]{0,16}$/; // "Search" + one short noun phrase, no "by ..."

describe('search placeholders are short and fit on a phone', () => {
  it('merchant Orders uses "Search orders"', async () => {
    render(<MemoryRouter><Orders store={STORE} onNavigate={() => {}} /></MemoryRouter>);
    const input = await screen.findByPlaceholderText('Search orders');
    expect(input.getAttribute('placeholder')).toMatch(SHORT);
  });

  it('merchant Products uses "Search products"', async () => {
    render(<ProductsList storeId={1} currency="SGD" />);
    const input = await screen.findByPlaceholderText('Search products');
    expect(input.getAttribute('placeholder')).toMatch(SHORT);
  });

  it('merchant Customers uses "Search customers"', async () => {
    render(<Customers storeId={1} currency="SGD" />);
    const input = await screen.findByPlaceholderText('Search customers');
    expect(input.getAttribute('placeholder')).toMatch(SHORT);
  });

  it('admin Merchants uses "Search merchants"', async () => {
    render(<MerchantsList onView={() => {}} onToggleSuspend={() => {}} busyId={null} reloadToken={0} />);
    const input = await screen.findByPlaceholderText('Search merchants');
    expect(input.getAttribute('placeholder')).toMatch(SHORT);
  });
});
