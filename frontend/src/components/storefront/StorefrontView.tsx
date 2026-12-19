import { useEffect, useMemo, useRef, useState } from 'react';
import { Package, ShoppingBag, Plus, MapPin, Clock, Search, X, Share2, Check, Tag } from 'lucide-react';
import { WhatsAppIcon } from '../icons/WhatsAppIcon';
import { formatMoney } from '../../lib/currency';
import { cloudinaryImage, cloudinarySrcSet } from '../../lib/cloudinary';
import { formatPreorderReady } from '../../lib/datetime';
import { bestsellerProductIds } from '../../lib/bestsellers';
import { offerValueLabel, offerScopeWord, offerMinSpendLine, offerExpiry } from '../../lib/offers';
import type { ProductResponse, PublicOffer } from '../../lib/api';
import type { SavedOrder } from '../../lib/lastOrder';
import { StorefrontStore, isOrderable, maxOrderQuantity, lowStockRemaining } from './storefrontTypes';
import { ShopPicture } from '../ShopPicture';
import { Chip } from '../Chip';
import { EmptyState } from '../EmptyState';
import { Toast } from '../Toast';
import { QuantityStepper } from './QuantityStepper';

interface StorefrontViewProps {
  store: StorefrontStore;
  products: ProductResponse[];
  /** Public offers to surface as a discovery carousel under the category chips. */
  offers?: PublicOffer[];
  onProductClick?: (productId: number) => void;
  onAddToCart?: (productId: number) => void;
  /** Per-product quantities of the PLAIN line already in the cart (drives the inline stepper). */
  quantities?: Record<number, number>;
  /** Total qty per product across all its cart lines - the count badge on modifier products. */
  productTotals?: Record<number, number>;
  onSetQuantity?: (productId: number, quantity: number) => void;
  cartCount?: number;
  /** Running cart subtotal incl. modifiers (from the hydrated cart). Falls back
   *  to a plain products×qty estimate when omitted (e.g. preview). */
  cartTotal?: number;
  onViewCart?: () => void;
  /** The "My order" pill: opens My orders when any order is saved, else the check order form. */
  onMyOrder?: () => void;
  /** The newest not-hidden order kept for this store, driving the shop strip. */
  recentOrder?: SavedOrder | null;
  /** Open the saved order's tracking page (same tab). */
  onOpenRecentOrder?: (token: string) => void;
  /** Hide the strip for the saved order (keeps it in My orders). */
  onDismissRecentOrder?: () => void;
  /** Preview mode (onboarding/edit): render read-only, no cart bar. */
  preview?: boolean;
}

const ALL = '__all__';
// Buttons/selection controls use a fixed brand colour, never the store theme.
const BRAND = 'var(--primary-solid)';

// Cover-band pill (My order, Share): white glass, fully rounded, small bold label.
const PILL: React.CSSProperties = {
  display: 'inline-flex', alignItems: 'center', gap: '6px',
  padding: '8px 12px', borderRadius: '999px', border: 'none', cursor: 'pointer',
  background: 'rgba(255, 255, 255, 0.92)', color: '#111827', fontSize: '12px', fontWeight: 600,
  boxShadow: '0 1px 4px rgba(0, 0, 0, 0.15)',
};

// Normalize a query for the pre-order synonym: lowercase, trim, and drop spaces and
// hyphens so "pre-order", "pre order" and "preorder" are the same token.
function normPreorder(s: string): string {
  return s.toLowerCase().trim().replace(/[\s-]+/g, '');
}

/** True when the typed text is asking for pre-order items: once hyphens and spaces
 *  are ignored it is a prefix of "preorder" of at least four characters, so "preo",
 *  "pre-o" and the full word all match, but the bare "pre" (three letters) does not. */
export function isPreOrderQuery(raw: string): boolean {
  const q = normPreorder(raw);
  return q.length >= 4 && 'preorder'.startsWith(q);
}

/** The shop text search for one product: a case-insensitive match on name,
 *  description or category name, plus pre-order items when the text asks for
 *  pre-order. An empty query matches everything. */
export function matchesShopSearch(
  p: { name: string; description: string | null; categoryName: string | null; preOrder: boolean },
  raw: string,
): boolean {
  const q = raw.trim().toLowerCase();
  if (!q) return true;
  const textMatch = [p.name, p.description, p.categoryName]
    .filter(Boolean)
    .some((field) => (field as string).toLowerCase().includes(q));
  return textMatch || (p.preOrder && isPreOrderQuery(raw));
}

// Each offer-card line stays on one line and ends in an ellipsis when too long.
const OFFER_LINE = { overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } as const;
// The small grey "First order special" pill at the top right of an offer card.
const FIRST_ORDER_PILL = {
  flexShrink: 0, background: 'var(--bg-card-subtle)', color: 'var(--text-secondary)',
  border: '1px solid var(--border-subtle)', borderRadius: 'var(--radius-pill)',
  fontSize: '11px', fontWeight: 600, padding: '2px 8px', whiteSpace: 'nowrap',
} as const;
// Store accent for the primary actions and the selected category bubble. Gated on
// the storefront root (see storefrontTheme): it is the saved colour when white text
// is readable on it, otherwise var(--primary-solid), i.e. the no-theme look.
const ACCENT = 'var(--sf-accent, var(--primary-solid))';

/** The round brand "+" on a product row (add, or open the PDP to choose options). */
const plusButtonStyle = (enabled: boolean): React.CSSProperties => ({
  width: '36px', height: '36px', borderRadius: 'var(--radius-field)', border: 'none',
  background: enabled ? ACCENT : '#E5E7EB', color: 'white',
  cursor: enabled ? 'pointer' : 'not-allowed',
  display: 'flex', alignItems: 'center', justifyContent: 'center',
});

/** The floating brand add/options control on a grid card's photo: a circle for
 *  "+"/add, a pill when it shows a modifier count. Carries a shadow so it reads
 *  against any photo. */
const floatBtnStyle = (enabled: boolean, pill: boolean): React.CSSProperties => ({
  height: '34px', minWidth: '34px', width: pill ? undefined : '34px',
  padding: pill ? '0 10px' : '0', borderRadius: pill ? '999px' : '50%', border: 'none',
  background: enabled ? ACCENT : '#9CA3AF', color: 'white',
  cursor: enabled ? 'pointer' : 'not-allowed',
  display: 'flex', alignItems: 'center', justifyContent: 'center',
  boxShadow: '0 1px 4px rgba(0,0,0,0.25)', fontSize: '14px', fontWeight: 700, lineHeight: 1,
});

/**
 * The public shop view - store header, category filter, product list. Purely
 * presentational and width-fluid, so it renders identically full-page and inside
 * a phone-frame preview. Interactions are no-ops unless handlers are provided.
 * The header uses the store's theme colour directly. Per the button colour rule
 * (see storefrontTheme.ts), only the Add to cart buttons and the selected category
 * bubble use --sf-accent: the exact saved colour with white text, or the brand-black
 * default when the store has no valid saved colour. Checkout, Place order and the
 * View cart bar stay black.
 */
export function StorefrontView({
  store,
  products,
  offers = [],
  onProductClick,
  onAddToCart,
  quantities = {},
  productTotals = {},
  onSetQuantity,
  cartCount = 0,
  cartTotal,
  onViewCart,
  onMyOrder,
  recentOrder,
  onOpenRecentOrder,
  onDismissRecentOrder,
  preview = false,
}: StorefrontViewProps) {
  const headerColor = store.themeColor || '#000000';
  const currency = store.currency;

  // Prefer the true subtotal (incl. modifiers) from the hydrated cart; fall back
  // to a plain estimate for preview surfaces that don't pass one.
  const barTotal = cartTotal ?? products.reduce((sum, p) => sum + (p.effectivePrice ?? p.price) * (quantities[p.id] ?? 0), 0);

  // Category chips, ordered by the merchant's displayOrder (then name), not by
  // the order products happen to load in.
  const categories = useMemo(() => {
    const byName = new Map<string, number>();
    products.forEach((p) => {
      if (!p.categoryName) return;
      const order = p.categoryDisplayOrder ?? Number.MAX_SAFE_INTEGER;
      // keep the smallest order seen for a name (all products in a category share it)
      if (!byName.has(p.categoryName) || order < (byName.get(p.categoryName) as number)) {
        byName.set(p.categoryName, order);
      }
    });
    return Array.from(byName.keys()).sort((a, b) => {
      const d = (byName.get(a) as number) - (byName.get(b) as number);
      return d !== 0 ? d : a.localeCompare(b);
    });
  }, [products]);

  const [activeCategory, setActiveCategory] = useState<string>(ALL);
  const [search, setSearch] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);
  // Which offer cards are expanded (accordion). Collapsed shows just value + name.
  const searchInputRef = useRef<HTMLInputElement>(null);
  // Focus the field the moment the search input expands.
  useEffect(() => { if (searchOpen) searchInputRef.current?.focus(); }, [searchOpen]);

  // Category chip AND text search combine (both must match). Search is
  // case-insensitive over name, description, and category name (never price), and
  // also finds pre-order items when the text asks for "pre-order" (see below).
  const visible = useMemo(() => {
    return products.filter((p) => {
      if (activeCategory !== ALL && p.categoryName !== activeCategory) return false;
      return matchesShopSearch(p, search);
    });
  }, [products, activeCategory, search]);

  // Bestseller badge: computed over the whole catalogue (not the filtered view),
  // so a leader stays flagged regardless of the active category or search. Uses
  // the storefront-only, fulfilled unitsSold the API already returns.
  const bestsellerIds = useMemo(() => bestsellerProductIds(products), [products]);

  const filtering = search.trim() !== '' || activeCategory !== ALL;

  // Share the storefront link with a fallback chain, so it always does something
  // even where the modern APIs are unavailable (e.g. an http LAN address, which is
  // not a secure context, so navigator.share and navigator.clipboard are both
  // absent): native share sheet -> async clipboard -> legacy execCommand copy ->
  // show the link in a toast so it can be copied by hand (the merchant Copy store
  // link pattern). The button flashes "Copied" whenever the link reached the
  // clipboard; a dismissed share sheet is not treated as an error.
  const [shareCopied, setShareCopied] = useState(false);
  const [shareToast, setShareToast] = useState<string | null>(null);
  const shareToastTimer = useRef<number | undefined>(undefined);

  // After Hide, the card is replaced in the same spot by a short grey note that
  // clears itself after about 10 seconds.
  const [showHiddenNote, setShowHiddenNote] = useState(false);
  const hiddenNoteTimer = useRef<number | undefined>(undefined);
  useEffect(() => () => { if (hiddenNoteTimer.current) window.clearTimeout(hiddenNoteTimer.current); }, []);
  const hideStrip = () => {
    onDismissRecentOrder?.();
    setShowHiddenNote(true);
    if (hiddenNoteTimer.current) window.clearTimeout(hiddenNoteTimer.current);
    hiddenNoteTimer.current = window.setTimeout(() => setShowHiddenNote(false), 10000);
  };

  const flashCopied = () => {
    setShareCopied(true);
    window.setTimeout(() => setShareCopied(false), 1600);
  };
  const showShareToast = (msg: string) => {
    setShareToast(msg);
    if (shareToastTimer.current) window.clearTimeout(shareToastTimer.current);
    shareToastTimer.current = window.setTimeout(() => setShareToast(null), 4000);
  };
  const copyViaExecCommand = (text: string): boolean => {
    try {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand('copy');
      document.body.removeChild(ta);
      return ok;
    } catch {
      return false;
    }
  };

  const shareShop = async () => {
    const url = window.location.origin + window.location.pathname;
    // 1. Native share sheet.
    if (navigator.share) {
      try {
        await navigator.share({ title: store.name || 'Shop', url });
        return;
      } catch (err) {
        // A dismissed/aborted sheet is a non-error - stop, don't fall through.
        if (err && (err as DOMException).name === 'AbortError') return;
        // Any other share failure falls through to copying.
      }
    }
    // 2. Async clipboard API.
    if (navigator.clipboard?.writeText) {
      try {
        await navigator.clipboard.writeText(url);
        flashCopied();
        return;
      } catch {
        /* fall through to the legacy copy */
      }
    }
    // 3. Legacy execCommand copy (works on insecure contexts).
    if (copyViaExecCommand(url)) {
      flashCopied();
      return;
    }
    // 4. Last resort: show the link so the user can copy it by hand.
    showShareToast(`Copy this link: ${url}`);
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', minHeight: '100%', background: 'var(--bg-app)' }}>
      <style>{`@media (max-width: 360px) { .shop-card-desc { display: none; } }`}</style>
      {shareToast && <Toast message={shareToast} />}
      {/* Theme-colour band - the store's brand colour across the top; the card
          overlaps its bottom so the two touch (only a vertical negative margin,
          so no horizontal pan). Share Shop sits in the top-right. */}
      <div style={{
        background: headerColor, height: '110px', position: 'relative',
        // Respect the notch/status bar if this is ever shown full-bleed (PWA/webview);
        // in a normal browser the inset is 0, so this is a no-op there.
        paddingTop: 'env(safe-area-inset-top, 0px)', boxSizing: 'content-box',
      }}>
        {!preview && (
          // My order + Share pills share one right-aligned row so they never
          // overlap, at any width or if one is hidden.
          <div style={{
            position: 'absolute',
            top: 'calc(env(safe-area-inset-top, 0px) + 24px)',
            right: 'calc(env(safe-area-inset-right, 0px) + 12px)',
            display: 'flex', alignItems: 'center', gap: '8px',
          }}>
            <button type="button" onClick={() => onMyOrder?.()} aria-label="My order" style={PILL}>
              <Package size={14} /> My order
            </button>
            <button type="button" onClick={shareShop} aria-label="Share shop" style={PILL}>
              {shareCopied ? <Check size={14} /> : <Share2 size={14} />}
              {shareCopied ? 'Copied' : 'Share'}
            </button>
          </div>
        )}
      </div>

      {/* Store card - white, left-aligned, overlapping the band. */}
      <div
        style={{
          background: 'white', borderRadius: 'var(--card-radius)', border: '1px solid var(--border-subtle)',
          margin: '-40px 12px 12px', padding: '16px',
          boxShadow: 'var(--shadow-card)', position: 'relative',
          display: 'flex', flexDirection: 'column', gap: '12px',
        }}
      >
        <div style={{ display: 'flex', gap: '12px', alignItems: 'flex-start' }}>
          <ShopPicture size={76} name={store.name} logoUrl={store.logoUrl} color={headerColor} imgWidth={128} />
          <div style={{ minWidth: 0, flex: 1 }}>
            <h1 style={{ fontSize: '20px', fontWeight: 700, margin: 0, color: '#111827', overflowWrap: 'anywhere' }}>
              {store.name || 'My Store'}
            </h1>
            {store.storeDescription && (
              // Capped at 200 chars upstream, so show it in full. Plain text (React
              // escapes it: no HTML is interpreted and links are not clickable).
              // pre-line keeps the merchant's line breaks; overflow-wrap:anywhere
              // breaks a long unbroken word or pasted link so it can never widen the
              // card (checked at a 360px phone width).
              <p
                style={{
                  fontSize: '13px', color: '#6B7280', margin: '4px 0 0', lineHeight: 1.45,
                  whiteSpace: 'pre-line', overflowWrap: 'anywhere',
                }}
              >
                {store.storeDescription}
              </p>
            )}
            {/* "X sold" count is intentionally hidden on the storefront (tracking kept
                on store.totalItemsSold). See docs/backlog.md - to be replaced by a
                seller gamification/badge system rather than a raw sold count. */}
          </div>
        </div>

        {/* Store info - hours, phone, address as one plain, left-aligned list
            (same colour, size and spacing, no separate band). */}
        {(store.operatingHours || store.phoneNumber || store.address) && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', fontSize: '12px', color: '#6B7280' }}>
            {store.operatingHours && (
              <span style={{ display: 'inline-flex', alignItems: 'flex-start', gap: '8px' }}>
                <Clock size={14} style={{ flexShrink: 0, marginTop: '1px', color: '#6B7280' }} />
                {/* Wraps naturally (typically <= 2 lines); never truncated. */}
                <span style={{ minWidth: 0, overflowWrap: 'anywhere', lineHeight: 1.45 }}>{store.operatingHours}</span>
              </span>
            )}
            {store.phoneNumber && (
              <a href={`https://wa.me/${store.phoneNumber.replace(/\D/g, '')}`} target="_blank" rel="noopener noreferrer"
                style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', color: 'inherit', textDecoration: 'none' }}>
                <WhatsAppIcon size={14} color="#6B7280" style={{ flexShrink: 0 }} /> {store.phoneNumber}
              </a>
            )}
            {store.address && (
              <a
                href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(store.address)}`}
                target="_blank" rel="noopener noreferrer"
                style={{ display: 'inline-flex', alignItems: 'flex-start', gap: '8px', color: 'inherit', textDecoration: 'none' }}
              >
                <MapPin size={14} style={{ flexShrink: 0, marginTop: '1px', color: '#6B7280' }} />
                <span style={{ minWidth: 0 }}>{store.address}</span>
              </a>
            )}
          </div>
        )}
      </div>

      {/* Recent-order strip: a card under the shop header for the newest saved
          order whose strip is not hidden. Not shown in preview. The card itself
          is not tappable; Track order opens that order's page in the same tab and
          Hide only hides the strip (the order stays in My orders). */}
      {!preview && recentOrder && !showHiddenNote && (
        <div style={{ background: 'white', border: '1px solid var(--border-subtle)', borderRadius: '12px', padding: '16px', margin: '12px 12px 0' }}>
          <div style={{ fontSize: '14px', fontWeight: 700, color: 'var(--text-primary)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            Your order{recentOrder.orderNumbers.length > 1 ? 's' : ''} {recentOrder.orderNumbers.map((n) => `#${n}`).join(', ')}
          </div>
          <div style={{ fontSize: '12px', color: 'var(--text-secondary)', marginTop: '2px' }}>Check how it's going</div>
          <div style={{ display: 'flex', gap: '8px', marginTop: '12px' }}>
            <button
              type="button"
              onClick={() => onOpenRecentOrder?.(recentOrder.token)}
              style={{ flex: 1, height: '40px', borderRadius: '8px', border: 'none', cursor: 'pointer', background: BRAND, color: 'white', fontSize: '13px', fontWeight: 700 }}
            >
              Track order
            </button>
            <button
              type="button"
              onClick={hideStrip}
              style={{ height: '40px', padding: '0 16px', borderRadius: '8px', border: '1px solid #D9D9D9', cursor: 'pointer', background: 'white', color: '#444', fontSize: '13px', fontWeight: 700 }}
            >
              Hide
            </button>
          </div>
        </div>
      )}
      {!preview && showHiddenNote && (
        <div style={{ fontSize: '12px', color: '#6B6B6B', margin: '12px 12px 0' }}>
          Hidden. You can find your order under My order.
        </div>
      )}

      {/* Sticky filter row: category chips + a search icon that expands, in place,
          into a full-width search field (chips hidden while it's open). One compact
          row either way, pinned so the customer can filter while scrolling. */}
      {products.length > 0 && (
        <div style={{ position: 'sticky', top: 0, zIndex: 15, background: 'white', padding: '10px 12px', display: 'flex', alignItems: 'center', gap: '8px' }}>
          {searchOpen ? (
            <>
              <div style={{ flex: 1, minWidth: 0, position: 'relative' }}>
                <Search size={16} style={{ position: 'absolute', left: '12px', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)', pointerEvents: 'none' }} />
                <input
                  ref={searchInputRef}
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search products"
                  aria-label="Search products"
                  style={{
                    width: '100%', padding: '9px 12px 9px 36px', borderRadius: '999px',
                    border: '1px solid var(--border-subtle)', background: 'var(--bg-card-subtle)',
                    fontSize: '14px', outline: 'none', color: 'var(--text-primary)',
                  }}
                />
              </div>
              <button
                aria-label="Close search"
                onClick={() => { setSearchOpen(false); setSearch(''); }}
                style={{ flexShrink: 0, width: '34px', height: '34px', borderRadius: '50%', border: 'none', background: 'transparent', color: 'var(--text-secondary)', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
              >
                <X size={18} />
              </button>
            </>
          ) : (
            <>
              <div style={{ flex: 1, minWidth: 0, display: 'flex', gap: '8px', overflowX: 'auto' }}>
                {categories.length > 0 && [{ key: ALL, label: 'All' }, ...categories.map((c) => ({ key: c, label: c }))].map((chip) => (
                  // Wrapper keeps the chip from shrinking so the row scrolls horizontally on phones.
                  <span key={chip.key} style={{ flexShrink: 0, display: 'inline-flex' }}>
                    <Chip label={chip.label} selected={activeCategory === chip.key}
                      onClick={() => setActiveCategory(chip.key)} selectedColor={ACCENT} />
                  </span>
                ))}
              </div>
              <button
                aria-label="Search products"
                onClick={() => setSearchOpen(true)}
                style={{ flexShrink: 0, width: '34px', height: '34px', borderRadius: '50%', border: '1px solid var(--border-subtle)', background: 'white', color: 'var(--text-secondary)', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
              >
                <Search size={18} />
              </button>
            </>
          )}
        </div>
      )}

      {/* Public offers discovery carousel: horizontally-scrollable cards so a
          browsing customer sees vouchers exist before checkout (where they apply
          one). Hidden entirely when the store has no public offers. */}
      {offers.length > 0 && (
        <div style={{ padding: '12px 12px 0' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '6px', marginBottom: '8px' }}>
            <Tag size={14} style={{ color: BRAND }} />
            <span style={{ fontSize: '13px', fontWeight: 700 }}>Offers</span>
          </div>
          <div className="no-scrollbar" style={{ display: 'flex', gap: '10px', overflowX: 'auto' }}>
            {offers.map((o) => {
              // Fixed four-line template, same for every card: value, name or scope word,
              // minimum spend, expiry. No tap to open.
              const line2 = o.name && o.name.trim() ? o.name : offerScopeWord(o);
              return (
                <div
                  key={o.code}
                  style={{ flexShrink: 0, width: '210px', textAlign: 'left', border: '1px solid var(--border-subtle)', borderRadius: 'var(--card-radius)', boxShadow: 'var(--shadow-card)', padding: '12px', background: 'white', alignSelf: 'flex-start' }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <span style={{ ...OFFER_LINE, flex: 1, minWidth: 0, fontSize: '15px', fontWeight: 700, color: BRAND }}>{offerValueLabel(o, store.currency)}</span>
                    {o.firstOrderOnly && <span style={FIRST_ORDER_PILL}>First order special</span>}
                  </div>
                  <div style={{ ...OFFER_LINE, fontSize: '12px', fontWeight: 600, marginTop: '4px' }}>{line2}</div>
                  <div style={{ ...OFFER_LINE, fontSize: '12px', color: 'var(--text-muted)', marginTop: '2px' }}>{offerMinSpendLine(o, store.currency)}</div>
                  <div style={{ ...OFFER_LINE, fontSize: '12px', color: 'var(--text-muted)', marginTop: '2px' }}>{offerExpiry(o) || 'No expiry'}</div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Product list */}
      <div style={{ flex: 1, padding: '12px', display: 'flex', flexDirection: 'column', gap: '10px' }}>
        {visible.length === 0 ? (
          <EmptyState text={filtering ? 'No products match.' : 'No products yet.'} />
        ) : (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: '10px' }}>
            {visible.map((p) => {
            const orderable = isOrderable(p);
            // A product with ANY modifier group can't be blind quick-added - its "+"
            // opens the PDP so the customer sees and chooses its options first. Only
            // truly plain products get the inline quick-add / stepper.
            const hasModifiers = (p.modifierGroups ?? []).length > 0;
            // Quantity of the plain line (no options, no note) - what the inline
            // stepper edits. Total is across ALL of the product's lines.
            const plainQty = quantities[p.id] ?? 0;
            const total = productTotals[p.id] ?? 0;
            // Show the tap-to-open count badge for modifier products, and also for a
            // plain product that has picked up note-bearing lines (total exceeds the
            // plain line): the inline stepper can only edit the plain line, so it
            // can't represent multiple lines. Such a product falls back to the badge
            // that opens the PDP, exactly like a modifier product, and its count
            // reflects every line rather than wrongly reverting to "+".
            const useBadge = hasModifiers || total !== plainQty;
            const badgeTotal = total;
            const readyLine = p.preOrder ? formatPreorderReady(p.preOrderReadyDate, p.preOrderReadyTimeStart, p.preOrderReadyTimeEnd) : null;
            return (
              <div
                key={p.id}
                onClick={() => onProductClick?.(p.id)}
                style={{
                  background: 'white', borderRadius: 'var(--card-radius)', border: '1px solid var(--border-subtle)',
                  boxShadow: 'var(--shadow-card)', overflow: 'hidden', minWidth: 0,
                  cursor: onProductClick ? 'pointer' : 'default',
                  display: 'flex', flexDirection: 'column',
                }}
              >
                {/* Square photo with the floating add / options control at its corner. */}
                <div style={{ position: 'relative', width: '100%', aspectRatio: '1', background: 'var(--bg-card-subtle)', display: 'flex', alignItems: 'center', justifyContent: 'center', overflow: 'hidden' }}>
                  {p.photoUrl
                    ? <img src={cloudinaryImage(p.photoUrl, 400)} srcSet={cloudinarySrcSet(p.photoUrl, 400)} width={400} height={400} alt={p.name} loading="lazy" decoding="async" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                    : <Package size={28} style={{ color: '#9CA3AF' }} />}

                  {/* Products with options: opens the PDP/decision sheet, showing the total
                      already in the cart (or "+"). Plain products: "+" quick-add until in
                      cart, then a stepper. */}
                  <div onClick={(e) => e.stopPropagation()} style={{ position: 'absolute', right: '8px', bottom: '8px' }}>
                    {useBadge ? (
                      <button
                        aria-label={
                          badgeTotal > 0
                            ? (hasModifiers
                                ? `${p.name}, ${badgeTotal} in cart, choose options`
                                : `${p.name}, ${badgeTotal} in cart`)
                            : `Choose options for ${p.name}`
                        }
                        disabled={!orderable || !onProductClick}
                        onClick={() => onProductClick?.(p.id)}
                        style={floatBtnStyle(orderable && !!onProductClick, badgeTotal > 0)}
                      >
                        {badgeTotal > 0 ? badgeTotal : <Plus size={18} />}
                      </button>
                    ) : plainQty > 0 && onSetQuantity ? (
                      <div style={{ background: 'white', borderRadius: '999px', boxShadow: '0 1px 4px rgba(0,0,0,0.25)' }}>
                        <QuantityStepper quantity={plainQty} onChange={(q) => onSetQuantity(p.id, q)} min={0} max={maxOrderQuantity(p)} size="sm" />
                      </div>
                    ) : (
                      <button
                        aria-label={`Add ${p.name}`}
                        disabled={!orderable || !onAddToCart}
                        onClick={() => onAddToCart?.(p.id)}
                        style={floatBtnStyle(orderable && !!onAddToCart, false)}
                      >
                        <Plus size={18} />
                      </button>
                    )}
                  </div>
                </div>

                {/* Name, description, price + badges - stacked below the photo. */}
                <div style={{ padding: '8px 10px 10px', minWidth: 0 }}>
                  <div style={{ fontSize: '13px', fontWeight: 600, color: 'var(--text-primary)', lineHeight: 1.3, display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden', overflowWrap: 'anywhere' }}>{p.name}</div>
                  {p.description && (
                    <div className="shop-card-desc" style={{ fontSize: '12px', color: 'var(--text-secondary)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', marginTop: '1px' }}>{p.description}</div>
                  )}
                  <div style={{ display: 'flex', alignItems: 'center', gap: '6px', marginTop: '6px', flexWrap: 'wrap' }}>
                    {p.onSale ? (
                      <>
                        <span style={{ fontSize: '14px', fontWeight: 700, color: '#DC2626' }}>{formatMoney(p.effectivePrice, currency)}</span>
                        <span style={{ fontSize: '12px', color: 'var(--text-muted)', textDecoration: 'line-through' }}>{formatMoney(p.price, currency)}</span>
                      </>
                    ) : (
                      <span style={{ fontSize: '14px', fontWeight: 700, color: 'var(--text-primary)' }}>{formatMoney(p.price, currency)}</span>
                    )}
                    {bestsellerIds.has(p.id) && <span style={{ fontSize: '9px', fontWeight: 600, color: '#1D4ED8', background: '#EFF6FF', padding: '2px 6px', borderRadius: 'var(--radius-pill)' }}>Bestseller</span>}
                    {p.preOrder && <span style={{ fontSize: '9px', fontWeight: 600, color: '#92400E', background: '#FEF3C7', padding: '2px 6px', borderRadius: 'var(--radius-pill)' }}>Pre-order</span>}
                    {!orderable && <span style={{ fontSize: '9px', fontWeight: 600, color: '#6B7280', background: 'var(--bg-card-subtle)', padding: '2px 6px', borderRadius: 'var(--radius-pill)' }}>Sold Out</span>}
                    {lowStockRemaining(p) !== null && <span style={{ fontSize: '9px', fontWeight: 600, color: '#C2410C', background: '#FFEDD5', padding: '2px 6px', borderRadius: 'var(--radius-pill)' }}>Only {lowStockRemaining(p)} left</span>}
                  </div>
                  {readyLine && (
                    <div style={{ fontSize: '10px', color: '#92400E', marginTop: '3px' }}>Ready {readyLine}</div>
                  )}
                </div>
              </div>
            );
            })}
          </div>
        )}

      </div>

      {/* Cart bar (brand-black) - shows the running total + item count */}
      {!preview && cartCount > 0 && onViewCart && (
        <div style={{ position: 'sticky', bottom: 0, padding: '12px', background: 'white', borderTop: '1px solid var(--border-subtle)' }}>
          <button
            onClick={onViewCart}
            style={{
              width: '100%', height: '46px', borderRadius: '12px', border: 'none', cursor: 'pointer',
              background: BRAND, color: 'white', fontSize: '14px', fontWeight: 600,
              display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px',
            }}
          >
            <ShoppingBag size={17} /> View cart · {formatMoney(barTotal, currency)} ({cartCount})
          </button>
        </div>
      )}
    </div>
  );
}
