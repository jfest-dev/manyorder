// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, cleanup, within, waitFor } from '@testing-library/react';
import { mockMatchMedia } from '../../test-utils/matchMedia';

const product = {
  id: 7, merchantId: 1, name: 'Flat White', description: 'Smooth', price: 500, salePrice: null,
  saleStartsAt: null, saleEndsAt: null, onSale: false, effectivePrice: 500, isActive: true,
  categoryId: null, categoryName: null, categoryDisplayOrder: null, stock: 5, sku: null,
  photoUrl: null, preOrder: false, preOrderReadyDate: null, preOrderReadyTimeStart: null,
  preOrderReadyTimeEnd: null, preOrderNote: null, modifierGroups: [], unitsSold: 0,
  createdAt: new Date().toISOString(),
};

const getProduct = vi.fn();
vi.mock('../../lib/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../lib/api')>();
  return {
    ...actual,
    productsApi: { ...actual.productsApi, get: () => getProduct() },
    categoriesApi: { ...actual.categoriesApi, list: () => Promise.resolve([]) },
  };
});

import { EditProduct } from './EditProduct';
import { ConfirmProvider } from '../ConfirmDialog';

function renderEdit() {
  render(
    <ConfirmProvider>
      <EditProduct storeId={1} productId={7} storeName="Kiri Brew" storeColor="#000000" currency="SGD" />
    </ConfirmProvider>,
  );
}

beforeEach(() => { cleanup(); mockMatchMedia(false); getProduct.mockReset().mockResolvedValue(product); });

describe('EditProduct live preview + photo box', () => {
  it('shows the real product page preview: no initials header, no fake Order now', async () => {
    renderEdit();
    const preview = await screen.findByTestId('product-page-preview');
    expect(within(preview).getByText('Flat White')).toBeTruthy();
    expect(within(preview).queryByText('Order now')).toBeNull();
    expect(within(preview).queryByText('KI')).toBeNull(); // old initials circle (Kiri -> KI)
    expect(within(preview).queryByText(/manyorder\.app\//)).toBeNull(); // old shop header
  });

  it('uses the shared square photo box', async () => {
    renderEdit();
    const box = await screen.findByTestId('product-photo-box');
    expect(box.style.aspectRatio).toBe('1 / 1');
    expect(box.style.maxWidth).toBe('240px');
  });

  it('shows nothing then a form skeleton while first loading, never the loading text', async () => {
    getProduct.mockReset().mockReturnValue(new Promise(() => {})); // never resolves
    const { container } = render(
      <ConfirmProvider><EditProduct storeId={1} productId={7} storeName="Kiri Brew" storeColor="#000000" currency="SGD" /></ConfirmProvider>,
    );
    expect(container.querySelector('.mo-skeleton')).toBeNull();
    await waitFor(() => expect(container.querySelector('.mo-skeleton')).toBeTruthy());
    expect(screen.queryByText('Loading product…')).toBeNull();
  });

  it('shows the error state and not the skeleton when the load fails', async () => {
    getProduct.mockReset().mockRejectedValue(new Error('nope'));
    const { container } = render(
      <ConfirmProvider><EditProduct storeId={1} productId={7} storeName="Kiri Brew" storeColor="#000000" currency="SGD" /></ConfirmProvider>,
    );
    expect(await screen.findByText('Could not load product')).toBeTruthy();
    expect(container.querySelector('.mo-skeleton')).toBeNull();
  });
});
