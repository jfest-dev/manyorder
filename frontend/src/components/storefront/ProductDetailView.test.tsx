// @vitest-environment jsdom
import { describe, it, expect, afterEach } from 'vitest';
import { render, screen, cleanup, fireEvent } from '@testing-library/react';
import { ProductDetailView } from './ProductDetailView';
import type { ProductResponse } from '../../lib/api';

const product: ProductResponse = {
  id: 1, merchantId: 0, name: 'Latte', description: '', price: 500, salePrice: null,
  saleStartsAt: null, saleEndsAt: null, onSale: false, effectivePrice: 500, isActive: true,
  categoryId: null, categoryName: null, categoryDisplayOrder: null, stock: 10, sku: null,
  photoUrl: null, preOrder: false, preOrderReadyDate: null, preOrderReadyTimeStart: null,
  preOrderReadyTimeEnd: null, preOrderNote: null, unitsSold: 0, createdAt: new Date().toISOString(),
  modifierGroups: [
    { id: 1, name: 'Size', minSelect: 1, maxSelect: 1, required: true, sortOrder: 0,
      options: [
        { id: 10, name: 'Small', priceDelta: 0, sortOrder: 0 },
        { id: 11, name: 'Large', priceDelta: 100, sortOrder: 1 },
      ] },
  ],
};

afterEach(cleanup);

describe('ProductDetailView selected option', () => {
  it('a picked option row shows a 1px black border plus a 1px black ring (2px total), in black not the shop colour', () => {
    render(<ProductDetailView product={product} currency="SGD" onAddToCart={() => {}} />);
    const row = screen.getByRole('button', { name: /Small/ });
    fireEvent.click(row);
    expect(row.style.border).toBe('1px solid var(--primary-solid)');
    expect(row.style.boxShadow).toBe('0 0 0 1px var(--primary-solid)');
    // Not the shop colour.
    expect(row.style.border).not.toContain('sf-accent');
  });
});
