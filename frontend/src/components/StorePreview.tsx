import { StorefrontView } from './storefront/StorefrontView';
import { storefrontTheme } from './storefront/storefrontTheme';
import type { StorefrontStore } from './storefront/storefrontTypes';
import type { ProductResponse } from '../lib/api';

interface StorePreviewProps {
  /** The store, built from the form's CURRENT values (not saved data). */
  store: StorefrontStore;
  /** The products to show, built from current values (empty is fine). */
  products: ProductResponse[];
  /** Heading shown above the phone. */
  label?: string;
  /** Optional caption under the phone (e.g. the store link). */
  caption?: string;
}

/**
 * The one shared live preview of a store's public page. It renders the real shop view
 * ({@link StorefrontView} in read-only preview mode) inside a phone frame, driven by the
 * form's current values, so every field the real shop shows appears here and updates as
 * the seller types. The same button colour rule applies: the exact saved colour (white
 * text) only for Add to cart and the selected category, black otherwise and when there is
 * no colour — set here once via {@link storefrontTheme} on the frame.
 */
export function StorePreview({ store, products, label = 'Live preview', caption }: StorePreviewProps) {
  return (
    <div>
      <div style={{ marginBottom: 12, textAlign: 'center' }}>
        <h3 className="text-small" style={{ color: 'var(--text-secondary)' }}>{label}</h3>
      </div>
      <div
        data-testid="store-preview"
        style={{
          ...(storefrontTheme(store.themeColor) as React.CSSProperties),
          width: 320, maxWidth: '100%', height: 620, margin: '0 auto',
          borderRadius: 28, overflow: 'hidden', border: '1px solid var(--border-strong)',
          background: 'white', display: 'flex', flexDirection: 'column',
        }}
      >
        <div style={{ flex: 1, minHeight: 0, overflowY: 'auto', background: 'white' }}>
          <StorefrontView preview store={store} products={products} />
        </div>
      </div>
      {caption && (
        <p className="text-xs" style={{ textAlign: 'center', color: 'var(--text-muted)', marginTop: 8 }}>{caption}</p>
      )}
    </div>
  );
}
