// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, cleanup, fireEvent, within } from '@testing-library/react';
import { mockMatchMedia } from '../../test-utils/matchMedia';

vi.mock('../../lib/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../lib/api')>();
  return { ...actual, categoriesApi: { ...actual.categoriesApi, list: () => Promise.resolve([]) } };
});

import { AddProducts } from './AddProducts';
import { ConfirmProvider } from '../ConfirmDialog';

function renderAdd() {
  render(<ConfirmProvider><AddProducts storeId={1} storeName="Kiri Brew" storeColor="#7C3AED" currency="SGD" /></ConfirmProvider>);
}

beforeEach(() => { cleanup(); mockMatchMedia(false); try { sessionStorage.clear(); } catch { /* ignore */ } });

describe('AddProducts live preview (the real product page)', () => {
  it('shows the product page, not the shop view with a logo header', () => {
    renderAdd();
    const preview = screen.getByTestId('product-page-preview');
    // Empty row -> the product page shows its placeholder name.
    expect(within(preview).getByText('New product')).toBeTruthy();
    // It is the product page, so the shop name / grid header does not appear in it.
    expect(within(preview).queryByText('Kiri Brew')).toBeNull();
    expect(within(preview).queryByText('No products yet.')).toBeNull();
    // The old shop-grid preview is gone.
    expect(screen.queryByTestId('store-preview')).toBeNull();
  });

  it('reflects the typed name and description live on the product page', () => {
    renderAdd();
    fireEvent.change(screen.getByPlaceholderText('Iced White'), { target: { value: 'Iced Latte' } });
    fireEvent.change(screen.getByPlaceholderText('250ml - Signature'), { target: { value: 'Cold and smooth' } });
    const preview = screen.getByTestId('product-page-preview');
    expect(within(preview).getByText('Iced Latte')).toBeTruthy();
    expect(within(preview).getByText('Cold and smooth')).toBeTruthy();
  });

  it('uses the shared square photo box', () => {
    renderAdd();
    const box = screen.getAllByTestId('product-photo-box')[0];
    expect(box.style.aspectRatio).toBe('1 / 1');
    expect(box.style.maxWidth).toBe('240px');
  });
});
