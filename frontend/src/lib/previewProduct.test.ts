import { describe, it, expect } from 'vitest';
import { toPreviewProduct, saleActiveNow, type PreviewProductInput } from './previewProduct';

const base: PreviewProductInput = {
  name: 'Iced Latte', description: 'Smooth and cold', price: 6, salePrice: null,
  saleStart: '', saleEnd: '', photoPreview: undefined, categoryName: 'Coffee',
  quantity: '10', preOrder: false, readyDate: '', readyTimeStart: '', readyTimeEnd: '', modifierGroupCount: 0,
};

describe('toPreviewProduct', () => {
  it('maps the typed fields onto the shop product shape', () => {
    const p = toPreviewProduct(base, 0);
    expect(p.name).toBe('Iced Latte');
    expect(p.description).toBe('Smooth and cold');
    expect(p.price).toBe(6);
    expect(p.categoryName).toBe('Coffee');
    expect(p.stock).toBe(10);
    expect(p.onSale).toBe(false);
    expect(p.effectivePrice).toBe(6);
  });

  it('handles empty fields gracefully', () => {
    const p = toPreviewProduct({ ...base, name: '  ', description: '', price: null, categoryName: null, quantity: '' }, 0);
    expect(p.name).toBe('New product'); // never blank
    expect(p.description).toBeNull();
    expect(p.price).toBe(0);
    expect(p.effectivePrice).toBe(0);
    expect(p.categoryName).toBeNull();
    expect(p.stock).toBe(0);
  });

  it('shows the sale price when the sale is live, within the window', () => {
    const live = toPreviewProduct({ ...base, price: 6, salePrice: 4, saleStart: '', saleEnd: '' }, 0);
    expect(live.onSale).toBe(true);
    expect(live.effectivePrice).toBe(4);
    // A future sale is not live yet.
    const future = toPreviewProduct({ ...base, price: 6, salePrice: 4, saleStart: '2999-01-01' }, 0);
    expect(future.onSale).toBe(false);
    expect(future.effectivePrice).toBe(6);
    // A sale price that isn't actually lower is not a sale.
    const notLower = toPreviewProduct({ ...base, price: 6, salePrice: 6 }, 0);
    expect(notLower.onSale).toBe(false);
  });

  it('reflects pre-order and options (modifier count)', () => {
    const p = toPreviewProduct({ ...base, preOrder: true, readyDate: '2099-01-01', modifierGroupCount: 2 }, 1);
    expect(p.preOrder).toBe(true);
    expect(p.preOrderReadyDate).toBe('2099-01-01');
    expect(p.modifierGroups.length).toBe(2);
    expect(p.id).toBe(2); // index + 1
  });
});

describe('saleActiveNow', () => {
  it('treats empty start/end as open-ended', () => {
    expect(saleActiveNow('', '')).toBe(true);
  });
  it('is false before the start and after the end', () => {
    expect(saleActiveNow('2999-01-01', '', '2026-01-01')).toBe(false);
    expect(saleActiveNow('', '2020-01-01', '2026-01-01')).toBe(false);
    expect(saleActiveNow('2020-01-01', '2999-01-01', '2026-01-01')).toBe(true);
  });
});
