import type { ProductResponse } from './api';

/** The in-progress product fields the live preview needs, taken straight from the
 *  Add-products form (current values, not saved data). */
export interface PreviewProductInput {
  name: string;
  description: string;
  price: number | null;
  salePrice: number | null;
  saleStart: string; // yyyy-MM-dd, '' = open-ended
  saleEnd: string;   // yyyy-MM-dd, '' = open-ended
  photoPreview?: string;
  categoryName?: string | null;
  quantity: string;
  preOrder: boolean;
  readyDate: string;
  readyTimeStart: string;
  readyTimeEnd: string;
  modifierGroupCount: number;
}

/** Whether a sale window is live today (an empty start or end is open-ended). */
export function saleActiveNow(saleStart: string, saleEnd: string, today = new Date().toLocaleDateString('en-CA')): boolean {
  if (saleStart && saleStart > today) return false;
  if (saleEnd && saleEnd < today) return false;
  return true;
}

/**
 * Map an in-progress product row to the {@link ProductResponse} shape the shop view
 * renders, so the preview shows exactly what the real shop card would: the name,
 * description, photo, category, price with the sale price when the sale is live, the
 * stock state, pre-order, and whether it has options. Nothing here is saved; it only
 * feeds the preview.
 */
export function toPreviewProduct(p: PreviewProductInput, index: number): ProductResponse {
  const price = p.price ?? 0;
  const sale = p.salePrice;
  const onSale = sale != null && sale < price && saleActiveNow(p.saleStart, p.saleEnd);
  const stock = p.quantity.trim() === '' ? 0 : Math.max(0, Math.trunc(Number(p.quantity)) || 0);
  return {
    id: index + 1, // synthetic, stable per position — preview only
    merchantId: 0,
    name: p.name.trim() || 'New product',
    description: p.description.trim() || null,
    price,
    salePrice: sale,
    saleStartsAt: null,
    saleEndsAt: null,
    onSale,
    effectivePrice: onSale ? (sale as number) : price,
    isActive: true,
    categoryId: null,
    categoryName: p.categoryName?.trim() || null,
    categoryDisplayOrder: null,
    stock,
    sku: null,
    photoUrl: p.photoPreview || null,
    preOrder: p.preOrder,
    preOrderReadyDate: p.preOrder && p.readyDate ? p.readyDate : null,
    preOrderReadyTimeStart: p.preOrder && p.readyTimeStart ? p.readyTimeStart : null,
    preOrderReadyTimeEnd: p.preOrder && p.readyTimeEnd ? p.readyTimeEnd : null,
    preOrderNote: null,
    modifierGroups: Array.from({ length: Math.max(0, p.modifierGroupCount) }, (_, i) => ({
      id: i + 1, name: '', minSelect: 0, maxSelect: null, required: false, sortOrder: i, options: [],
    })),
    unitsSold: 0,
    createdAt: new Date().toISOString(),
  };
}
