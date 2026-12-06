import type { CSSProperties } from 'react';
import { ProductDetailView } from './storefront/ProductDetailView';
import { storefrontTheme } from './storefront/storefrontTheme';
import type { ProductResponse } from '../lib/api';

interface ProductPagePreviewProps {
  /** The product to show, built from the form's CURRENT values (null = nothing yet). */
  product: ProductResponse | null;
  /** The store's theme colour, so the preview uses the shop's accent. */
  storeColor: string;
  currency: string;
  label?: string;
}

/**
 * The one shared live preview of a product's real shop page, used by Add product and
 * Edit product so they can't drift apart. It renders the actual {@link ProductDetailView}
 * in read-only preview mode inside a phone frame — no shop logo header, no initials, no
 * fake Save button — driven by the form's current values, updating as the seller types.
 */
export function ProductPagePreview({ product, storeColor, currency, label = 'Live preview' }: ProductPagePreviewProps) {
  return (
    <div style={{ position: 'sticky', top: '24px', alignSelf: 'start' }}>
      <div style={{ marginBottom: 12, textAlign: 'center' }}>
        <h3 className="text-small" style={{ color: 'var(--text-secondary)' }}>{label}</h3>
      </div>
      <div
        data-testid="product-page-preview"
        style={{
          ...(storefrontTheme(storeColor) as CSSProperties),
          width: 320, maxWidth: '100%', height: 620, margin: '0 auto',
          borderRadius: 28, overflow: 'hidden', border: '1px solid var(--border-strong)',
          background: 'white', display: 'flex', flexDirection: 'column',
        }}
      >
        <div style={{ flex: 1, minHeight: 0, overflowY: 'auto', background: 'white' }}>
          {product && <ProductDetailView preview product={product} currency={currency} />}
        </div>
      </div>
    </div>
  );
}
