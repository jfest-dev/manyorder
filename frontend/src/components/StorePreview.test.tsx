// @vitest-environment jsdom
import { describe, it, expect, beforeEach } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';
import { StorePreview } from './StorePreview';
import { toPreviewProduct } from '../lib/previewProduct';
import type { StorefrontStore } from './storefront/storefrontTypes';

const STORE: StorefrontStore = {
  name: 'Kiri Brew', storeDescription: 'Great coffee', logoUrl: null, themeColor: '#7C3AED',
  currency: 'SGD', phoneNumber: '+6591234567', address: '1 Test St', operatingHours: 'Mon-Fri 9-5',
};

beforeEach(() => cleanup());

describe('StorePreview', () => {
  it('renders the real shop header fields from the given store', () => {
    render(<StorePreview store={STORE} products={[]} />);
    expect(screen.getByTestId('store-preview')).toBeTruthy();
    expect(screen.getByText('Kiri Brew')).toBeTruthy();
    expect(screen.getByText('Great coffee')).toBeTruthy();
    expect(screen.getByText('+6591234567')).toBeTruthy();
    expect(screen.getByText('1 Test St')).toBeTruthy();
    // No products → the shop's empty state, handled gracefully.
    expect(screen.getByText('No products yet.')).toBeTruthy();
  });

  it('renders product cards from the given products', () => {
    const products = [toPreviewProduct({
      name: 'Iced Latte', description: 'Cold', price: 6, salePrice: null, saleStart: '', saleEnd: '',
      categoryName: 'Coffee', quantity: '10', preOrder: false, readyDate: '', readyTimeStart: '', readyTimeEnd: '',
      modifierGroupCount: 0,
    }, 0)];
    render(<StorePreview store={STORE} products={products} />);
    expect(screen.getByText('Iced Latte')).toBeTruthy();
    expect(screen.getByText('Cold')).toBeTruthy();
  });

  it('handles an empty store (no name/colour) without crashing', () => {
    render(<StorePreview store={{ name: '', currency: 'SGD' }} products={[]} />);
    expect(screen.getByTestId('store-preview')).toBeTruthy();
    expect(screen.getByText('My Store')).toBeTruthy(); // the shop's own fallback name
  });
});
