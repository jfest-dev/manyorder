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

describe('AddProducts live preview', () => {
  it('shows the store and the empty shop state until a product has content', () => {
    renderAdd();
    const preview = screen.getByTestId('store-preview');
    expect(within(preview).getByText('Kiri Brew')).toBeTruthy();
    expect(within(preview).getByText('No products yet.')).toBeTruthy();
  });

  it('reflects a product in the preview as its name is typed', () => {
    renderAdd();
    fireEvent.change(screen.getByPlaceholderText('Iced White'), { target: { value: 'Iced Latte' } });
    const preview = screen.getByTestId('store-preview');
    expect(within(preview).getByText('Iced Latte')).toBeTruthy();
  });

  it('reflects the typed description in the preview too', () => {
    renderAdd();
    fireEvent.change(screen.getByPlaceholderText('Iced White'), { target: { value: 'Iced Latte' } });
    fireEvent.change(screen.getByPlaceholderText('250ml - Signature'), { target: { value: 'Cold and smooth' } });
    const preview = screen.getByTestId('store-preview');
    expect(within(preview).getByText('Cold and smooth')).toBeTruthy();
  });
});
