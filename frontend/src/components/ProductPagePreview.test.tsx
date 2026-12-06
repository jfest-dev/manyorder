// @vitest-environment jsdom
import { describe, it, expect, afterEach } from 'vitest';
import { render, screen, cleanup, within } from '@testing-library/react';
import { ProductPagePreview } from './ProductPagePreview';
import type { ProductResponse } from '../lib/api';

const product: ProductResponse = {
  id: 1, merchantId: 0, name: 'Flat White', description: 'Smooth and strong', price: 500,
  salePrice: null, saleStartsAt: null, saleEndsAt: null, onSale: false, effectivePrice: 500,
  isActive: true, categoryId: null, categoryName: null, categoryDisplayOrder: null, stock: 5,
  sku: null, photoUrl: null, preOrder: false, preOrderReadyDate: null, preOrderReadyTimeStart: null,
  preOrderReadyTimeEnd: null, preOrderNote: null, modifierGroups: [], unitsSold: 0,
  createdAt: new Date().toISOString(),
};

afterEach(cleanup);

describe('ProductPagePreview', () => {
  it('renders the real product page (the product name), with no store header, initials or fake Save', () => {
    render(<ProductPagePreview product={product} storeColor="#000000" currency="SGD" />);
    const preview = screen.getByTestId('product-page-preview');
    expect(within(preview).getByText('Flat White')).toBeTruthy();
    // The old mock chrome is gone.
    expect(within(preview).queryByText('Order now')).toBeNull();
    expect(within(preview).queryByText(/manyorder\.app\//)).toBeNull();
    expect(within(preview).queryByText('MS')).toBeNull(); // initials placeholder
  });
});
