import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Navigate, Route, Routes, useLocation, useNavigate, useParams } from 'react-router-dom';
import { Toast } from '../Toast';
import { useStoreStream } from '../../hooks/useStoreStream';
import {
  storefrontApi, ApiError,
  type PublicStoreResponse, type ProductResponse, type GuestCheckoutResult, type PublicOffer,
} from '../../lib/api';
import { StorefrontView } from './StorefrontView';
import { ProductDetailView } from './ProductDetailView';
import { CartDecisionSheet } from './CartDecisionSheet';
import { CartView } from './CartView';
import { CheckoutView } from './CheckoutView';
import { OrderConfirmationView } from './OrderConfirmationView';
import { OrderLookupView } from './OrderLookupView';
import { MyOrdersView } from './MyOrdersView';
import { storefrontTheme } from './storefrontTheme';
import { StorefrontErrorBoundary } from './StorefrontErrorBoundary';
import { ShopSkeleton, useSkeletonDelay } from '../Skeleton';
import { purgeRecentOrderRecall } from '../../lib/legacyCleanup';
import { saveOrder, loadOrders, hideOrderStrip, markOrderFinished, type SavedOrder } from '../../lib/lastOrder';
import { isFinished } from './OrderProgress';
import {
  parseCart, addLine, setLineQty, removeLine, updateLine, hydrateCart, healCart, reconcileStock,
  cartLineCount, plainQuantities, productTotals, plainSignature, lineSignature,
  type CartItem, type CartLine, type StockAdjustment,
} from '../../lib/cart';

/**
 * Public storefront container mounted at /:slug/*. Fetches the store + products,
 * owns the guest cart (persisted per store), and routes between shop / PDP /
 * cart / checkout / confirmation as full pages. No auth, no dashboard chrome.
 */
export function StorefrontApp() {
  const { slug = '' } = useParams();
  const navigate = useNavigate();

  const [store, setStore] = useState<PublicStoreResponse | null>(null);
  const [products, setProducts] = useState<ProductResponse[]>([]);
  const [loading, setLoading] = useState(true);
  const showShopSkeleton = useSkeletonDelay(loading);
  const [notFound, setNotFound] = useState(false);

  const [cart, setCart] = useState<CartItem[]>([]);
  const [offers, setOffers] = useState<PublicOffer[]>([]);
  const [orderResult, setOrderResult] = useState<GuestCheckoutResult | null>(null);
  // Recent app-checkout orders kept for this store (newest first, up to 5): an
  // unfinished order until it finishes (60 day safety limit), a finished one for
  // 24 hours; loadOrders also migrates the old single-order key and drops expired.
  const [orders, setOrders] = useState<SavedOrder[]>([]);
  // Product whose "already in cart?" decision sheet is open (shop grid). null = closed.
  const [decisionProductId, setDecisionProductId] = useState<number | null>(null);
  // Background stock reconcile: set when the cart-open re-check clamped the cart,
  // so the cart page shows what changed via the "Your cart was updated" banner.
  const [stockAdjustments, setStockAdjustments] = useState<StockAdjustment[]>([]);

  const cartKey = store ? `manyorder_cart_${store.id}` : null;

  // Clear any last-order copy the removed recall shortcut may have left behind.
  useEffect(() => { purgeRecentOrderRecall(); }, []);

  // Read the saved orders when the shop loads; expired ones are dropped inside
  // loadOrders, so this also enforces the finished and safety-limit cutoffs.
  useEffect(() => { setOrders(loadOrders(slug)); }, [slug]);

  // The strip candidate: the newest order that is not hidden and not already
  // known finished. A finished order (finishedAt set) never shows a strip.
  const stripCandidate = orders.find((o) => !o.dismissed && o.finishedAt == null) ?? null;
  // The strip stays hidden until its one status check confirms it is unfinished
  // (so a finished order never flashes). A failed check leaves the status unknown
  // and still shows the strip.
  const [stripShow, setStripShow] = useState(false);
  useEffect(() => {
    setStripShow(false);
    if (!stripCandidate) return;
    let cancelled = false;
    storefrontApi.trackOrder(stripCandidate.token)
      .then((res) => {
        if (cancelled) return;
        const finished = res.orders.length > 0 && res.orders.every((o) => isFinished(o.status));
        if (finished) markOrderFinished(slug, stripCandidate.token);
        setStripShow(!finished);
      })
      .catch(() => { if (!cancelled) setStripShow(true); });
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stripCandidate?.token, slug]);
  const stripOrder = stripShow ? stripCandidate : null;

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setNotFound(false);
    storefrontApi.getStore(slug)
      .then(async (s) => {
        if (cancelled) return;
        setStore(s);
        const list = await storefrontApi.getProducts(s.id);
        if (!cancelled) setProducts(list);
        // Public offers are non-critical: a failure just hides the section.
        storefrontApi.getOffers(s.id).then((o) => { if (!cancelled) setOffers(o); }).catch(() => {});
      })
      .catch(() => { if (!cancelled) setNotFound(true); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [slug]);

  // Keep the latest cart for the quiet reload's heal step without re-creating the
  // reload (which would tear the stream down) on every cart change.
  const cartRef = useRef(cart);
  useEffect(() => { cartRef.current = cart; }, [cart]);

  // One calm notice, shown in the shared toast when a live update changed the cart.
  const [cartNotice, setCartNotice] = useState<string | null>(null);
  useEffect(() => {
    if (!cartNotice) return;
    const t = window.setTimeout(() => setCartNotice(null), 4000);
    return () => window.clearTimeout(t);
  }, [cartNotice]);

  // A quiet reload: refetch store, products and offers with no skeleton, no blank
  // state and no scroll change (the open page, its search, filter and cart all stay),
  // then re-heal the cart. When healing removed or changed a line (a deactivated or
  // deleted product, or a dropped modifier option) the cart reference changes, so we
  // adopt it and show one calm notice; an unchanged cart is left exactly as it is and
  // nothing is shown. Price and promotion changes flow through the cart's live
  // re-hydration against the fresh products, no notice needed.
  const quietReload = useCallback(async () => {
    const s = await storefrontApi.getStore(slug);
    const list = await storefrontApi.getProducts(s.id);
    const offs = await storefrontApi.getOffers(s.id).catch(() => null);
    // Read the pre-reload cart BEFORE publishing the fresh products: setProducts also
    // drives the self-heal effect, so capturing after it would race that heal and miss
    // the change we are meant to notice.
    const current = cartRef.current;
    const healed = healCart(current, list);
    setStore(s);
    setProducts(list);
    if (offs) setOffers(offs);
    if (healed !== current) {
      setCart(healed);
      setCartNotice('Some items in your cart were updated.');
    }
  }, [slug]);

  // Serialise reloads: never two at once. A signal arriving mid-reload queues exactly
  // one more run afterwards, so a burst collapses to a single trailing refresh. A
  // failed reload is swallowed; the next signal or visibility return heals.
  const reloadingRef = useRef(false);
  const pendingReloadRef = useRef(false);
  const runReload = useCallback(async () => {
    if (reloadingRef.current) { pendingReloadRef.current = true; return; }
    reloadingRef.current = true;
    try {
      do {
        pendingReloadRef.current = false;
        try { await quietReload(); } catch { /* quiet: the page stays as it is */ }
      } while (pendingReloadRef.current);
    } finally {
      reloadingRef.current = false;
    }
  }, [quietReload]);

  // The live store-changed stream: open while the shop is loaded and the tab is
  // visible, reload on a signal, and reload once on visibility return (then reopen).
  // No timer or polling anywhere.
  useStoreStream({
    enabled: !loading && !notFound && !!store,
    slug,
    onStoreChanged: runReload,
    onReopen: runReload,
  });

  // Per-shop page title (visible in the tab and to JS-running search engines);
  // restored to the app default when leaving the storefront.
  useEffect(() => {
    if (store?.name) document.title = `${store.name} · ManyOrder`;
    return () => { document.title = 'ManyOrder'; };
  }, [store?.name]);

  useEffect(() => {
    if (!cartKey) return;
    setCart(parseCart(localStorage.getItem(cartKey)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cartKey]);

  useEffect(() => {
    if (cartKey) localStorage.setItem(cartKey, JSON.stringify(cart));
  }, [cart, cartKey]);

  // Once products are loaded, self-heal any cart lines orphaned by a product edit
  // (drop dead option ids + merge lines that become identical). healCart returns
  // the same reference when nothing changed, so this is a no-op on a healthy cart.
  useEffect(() => {
    if (products.length === 0) return;
    setCart((prev) => healCart(prev, products));
  }, [products]);


  // Resolve cart lines against the freshly-fetched products every render, so
  // cart and checkout always show current price / name / modifiers / pre-order
  // details. Lines whose product no longer exists are dropped.
  const hydratedCart = useMemo<CartLine[]>(() => hydrateCart(cart, products), [cart, products]);

  // Count the resolved lines, not the raw cart, so an orphaned line (e.g. a
  // hard-deleted product) can't show a count with nothing in the cart.
  const cartCount = useMemo(() => cartLineCount(hydratedCart), [hydratedCart]);
  const cartSubtotal = useMemo(() => hydratedCart.reduce((s, l) => s + l.lineSubtotal, 0), [hydratedCart]);
  // Shop grid stepper reflects the PLAIN line (no modifiers/notes) per product.
  const quantities = useMemo(() => plainQuantities(cart), [cart]);
  // Total qty per product across all its lines - the count badge on modifier products.
  const totalsByProduct = useMemo(() => productTotals(cart), [cart]);

  // Add a line - same product with different modifiers/notes is a separate line.
  const addToCart = (
    productId: number, quantity = 1, modifierOptionIds: number[] = [], notes?: string,
  ) => {
    setStockAdjustments([]); // a new add is a fresh intent; drop any stale notice
    setCart((prev) => addLine(prev, { productId, quantity, modifierOptionIds, notes }));
  };

  // The shop grid stepper edits the plain line for a product by its signature.
  const setPlainQty = (productId: number, quantity: number) =>
    setCart((prev) => setLineQty(prev, plainSignature(productId), quantity));

  // Cart-page handlers operate on a specific line by its signature. Editing the
  // cart dismisses any stale "we updated your cart" notice.
  const setLineQtyBySig = (signature: string, quantity: number) => {
    setStockAdjustments([]);
    setCart((prev) => setLineQty(prev, signature, quantity));
  };
  const removeLineBySig = (signature: string) => {
    setStockAdjustments([]);
    setCart((prev) => removeLine(prev, signature));
  };
  // Bump an existing line by one (from the shop-grid "already in cart?" sheet).
  // Stays on the shop; the cart bar reflects the new total.
  const incrementLineBySig = (signature: string) => {
    setCart((prev) => {
      const line = prev.find((it) => lineSignature(it) === signature);
      return line ? setLineQty(prev, signature, line.quantity + 1) : prev;
    });
  };
  // Replace an edited cart line's choices, then return to the cart. The edit PDP
  // is a transient step opened from the cart, so pop it off history (rather than
  // pushing a fresh cart) - Back from the cart then returns to the cart's origin,
  // not the PDP. Falls back to a plain cart nav if somehow there's no history.
  const updateLineBySig = (
    oldSignature: string, productId: number, quantity: number, modifierOptionIds: number[], notes?: string,
  ) => {
    setCart((prev) => updateLine(prev, oldSignature, { productId, quantity, modifierOptionIds, notes }));
    const idx = (window.history.state as { idx?: number } | null)?.idx ?? 0;
    if (idx > 0) navigate(-1);
    else goCart();
  };

  const goShop = () => navigate(`/${slug}`);
  const goCart = () => navigate(`/${slug}/cart`);
  const goCheckout = () => navigate(`/${slug}/checkout`);

  // Background stock re-check, run when the cart opens. It never blocks checkout
  // and shows no status text: if it finds a line clamped to live stock it updates
  // the cart and surfaces the "Your cart was updated" banner, otherwise it clears
  // any stale banner. Best-effort; the server checkout is the final guard, so a
  // failed re-check is simply ignored.
  const checkStockInBackground = async () => {
    if (!store) return;
    try {
      const fresh = await storefrontApi.getProducts(store.id);
      setProducts(fresh);
      const { cart: reconciled, adjustments } = reconcileStock(cart, fresh);
      if (adjustments.length > 0) {
        setCart(reconciled);
        setStockAdjustments(adjustments);
      } else {
        setStockAdjustments([]);
      }
    } catch {
      /* ignore: checkout is not blocked and the server guards stock at order time */
    }
  };
  const goTrack = () => navigate(`/${slug}/track`);
  const goProduct = (id: number) => navigate(`/${slug}/p/${id}`);
  // The My order pill: go to the list when any order is saved, else the check form.
  const goMyOrder = () => navigate(orders.length > 0 ? `/${slug}/orders` : `/${slug}/track`);
  // Stable so the My orders fetch does not re-run on every render.
  const markFinished = useCallback((token: string) => markOrderFinished(slug, token), [slug]);

  // A header "Back" returns to the actual previous screen (pops history), so an
  // edit opened from the cart goes back to the cart, not a fixed default. Falls
  // back to the shop when there's no in-app history (a direct deep link) so Back
  // never leaves the store. React Router stamps an incrementing idx on history.
  const goBack = () => {
    const idx = (window.history.state as { idx?: number } | null)?.idx ?? 0;
    if (idx > 0) navigate(-1);
    else goShop();
  };

  // Tapping a product on the shop grid. If it has options AND is already in the
  // cart, ask up front (bump an existing choice, or go to the PDP for a new one);
  // otherwise go straight to the PDP.
  const openProduct = (productId: number) => {
    const product = products.find((p) => p.id === productId);
    const hasModifiers = (product?.modifierGroups?.length ?? 0) > 0;
    const already = hydratedCart.some((l) => l.product.id === productId);
    if (hasModifiers && already) setDecisionProductId(productId);
    else goProduct(productId);
  };

  const decisionProduct = decisionProductId != null ? products.find((p) => p.id === decisionProductId) ?? null : null;
  const decisionLines = decisionProductId != null ? hydratedCart.filter((l) => l.product.id === decisionProductId) : [];

  if (loading) {
    return <Frame>{showShopSkeleton ? <ShopSkeleton /> : null}</Frame>;
  }
  if (notFound || !store) {
    return <Frame><Centered><strong>Store not found</strong><div style={{ fontSize: '13px', color: 'var(--text-secondary)', marginTop: '6px' }}>This store link doesn’t exist or is no longer available.</div></Centered></Frame>;
  }

  return (
    <Frame rootStyle={storefrontTheme(store.themeColor) as React.CSSProperties}>
      <StorefrontErrorBoundary onBackToShop={goShop}>
        <Routes>
          <Route index element={
            <StorefrontView
              store={store}
              products={products}
              offers={offers}
              onProductClick={openProduct}
              onAddToCart={(id) => addToCart(id, 1)}
              quantities={quantities}
              productTotals={totalsByProduct}
              onSetQuantity={setPlainQty}
              cartCount={cartCount}
              cartTotal={cartSubtotal}
              onViewCart={goCart}
              onMyOrder={goMyOrder}
              recentOrder={stripOrder}
              onOpenRecentOrder={(t) => navigate(`/track/${t}`)}
              onDismissRecentOrder={() => {
                if (stripOrder) { hideOrderStrip(slug, stripOrder.token); setOrders(loadOrders(slug)); }
              }}
            />
          } />
          <Route path="p/:productId" element={
            <PdpRoute products={products} store={store} cart={hydratedCart}
              onAddToCart={(id, qty, optionIds, notes) => {
                addToCart(id, qty, optionIds, notes);
                // GrabFood-style: after adding, stay on the shop so the customer
                // keeps browsing (the cart bar/badge update live); the cart only
                // opens when they tap it. The add PDP is a transient step launched
                // from the shop (first add, or "add a new one" from the sheet), so
                // pop it back to the shop; fall back to the shop on a deep link.
                const idx = (window.history.state as { idx?: number } | null)?.idx ?? 0;
                if (idx > 0) navigate(-1);
                else goShop();
              }}
              onUpdateLine={updateLineBySig}
              onBack={goBack} />
          } />
          <Route path="cart" element={
            <CartView
              items={hydratedCart}
              currency={store.currency}
              onQtyChange={setLineQtyBySig}
              onRemove={removeLineBySig}
              onEditLine={(line) => navigate(`/${slug}/p/${line.product.id}`, { state: { editSignature: line.signature } })}
              onCheckout={goCheckout}
              onOpen={checkStockInBackground}
              stockAdjustments={stockAdjustments}
              onBack={goBack}
              onBrowseShop={goShop}
            />
          } />
          <Route path="checkout" element={
            hydratedCart.length === 0
              ? <Navigate to={`/${slug}`} replace />
              : <CheckoutView store={store} items={hydratedCart} offers={offers} onBack={goBack}
                  onStaleCart={() => { void runReload(); }}
                  onPlaced={(result) => {
                    setOrderResult(result);
                    setCart([]);
                    // Remember the just-placed order for the shop strip (only when
                    // it has a tracking token to open). Keeps the latest only.
                    if (result.trackingToken) {
                      const numbers = result.orders && result.orders.length > 0
                        ? result.orders.map((o) => o.orderId)
                        : [result.orderId];
                      saveOrder(slug, result.trackingToken, numbers);
                      setOrders(loadOrders(slug));
                    }
                    navigate(`/${slug}/confirmation`);
                  }} />
          } />
          <Route path="confirmation" element={
            <ConfirmationRoute store={store} result={orderResult} onBackToShop={goShop} />
          } />
          <Route path="track" element={
            <OrderLookupView store={store} onBack={goBack} onBackToShop={goShop} />
          } />
          <Route path="orders" element={
            <MyOrdersView
              orders={orders}
              onBack={goBack}
              onOpenOrder={(t) => navigate(`/track/${t}`)}
              onCheckAnother={goTrack}
              onFinished={markFinished}
            />
          } />
          <Route path="*" element={<Navigate to={`/${slug}`} replace />} />
        </Routes>
      </StorefrontErrorBoundary>

      {decisionProduct && (
        <CartDecisionSheet
          productName={decisionProduct.name}
          currency={store.currency}
          lines={decisionLines}
          onAddOne={(sig) => { incrementLineBySig(sig); setDecisionProductId(null); }}
          onAddNew={() => { const id = decisionProduct.id; setDecisionProductId(null); goProduct(id); }}
          onClose={() => setDecisionProductId(null)}
        />
      )}

      {cartNotice && <Toast message={cartNotice} />}
    </Frame>
  );
}

/**
 * The confirmation page, shown from the just-placed order held in memory. On a
 * reload or reopened tab (no in-memory result) it falls back to the shop; the
 * customer returns to an order via the tracking link or Find my order, which
 * re-fetch fresh and cache nothing on the device.
 */
function ConfirmationRoute({ store, result, onBackToShop }: {
  store: PublicStoreResponse;
  result: GuestCheckoutResult | null;
  onBackToShop: () => void;
}) {
  if (result) return <OrderConfirmationView result={result} store={store} onBackToShop={onBackToShop} />;
  return <Navigate to={`/${store.slug}`} replace />;
}

/**
 * Reads :productId from the route and renders the PDP (or falls back to shop).
 * Router state `{ editSignature }` reopens an existing cart line for editing;
 * otherwise the PDP is in plain add mode (the "already in cart?" decision is made
 * on the shop grid before reaching here).
 */
function PdpRoute({ products, store, cart, onAddToCart, onUpdateLine, onBack }: {
  products: ProductResponse[];
  store: PublicStoreResponse;
  cart: CartLine[];
  onAddToCart: (productId: number, quantity: number, modifierOptionIds: number[], notes?: string) => void;
  onUpdateLine: (oldSignature: string, productId: number, quantity: number, modifierOptionIds: number[], notes?: string) => void;
  onBack: () => void;
}) {
  const { productId } = useParams();
  const location = useLocation();
  const editSignature = (location.state as { editSignature?: string } | null)?.editSignature;
  const product = products.find((p) => String(p.id) === productId);
  if (!product) return <Navigate to={`/${store.slug}`} replace />;

  // With an explicit edit target, reopen that exact line. Otherwise: a no-modifier
  // product has only one possible cart line (its plain line), so opening it from the
  // grid reflects/edits that line instead of stacking a new one. Modifier products
  // stay additive on a fresh open (each open configures a possibly-new combination).
  const editingLine = editSignature
    ? cart.find((l) => l.product.id === product.id && l.signature === editSignature)
    : product.modifierGroups.length === 0
      ? cart.find((l) => l.signature === plainSignature(product.id))
      : undefined;

  return (
    <ProductDetailView
      product={product}
      currency={store.currency}
      onAddToCart={onAddToCart}
      onUpdateLine={onUpdateLine}
      onBack={onBack}
      allowItemNotes={store.itemNotesEnabled}
      mode={editingLine ? 'edit' : 'add'}
      editingSignature={editingLine?.signature}
      initialOptionIds={editingLine?.modifierOptionIds}
      initialNotes={editingLine?.notes}
      initialQuantity={editingLine?.quantity}
    />
  );
}

/** Centered, mobile-width frame the whole storefront lives in. */
function Frame({ children, rootStyle }: { children: React.ReactNode; rootStyle?: React.CSSProperties }) {
  return (
    <div style={{ minHeight: '100dvh', background: 'var(--bg-app)', display: 'flex', justifyContent: 'center' }}>
      <div style={{ width: '100%', maxWidth: '480px', minHeight: '100dvh', background: 'white', boxShadow: '0 0 40px rgba(0,0,0,0.06)', display: 'flex', flexDirection: 'column', ...rootStyle }}>
        {children}
      </div>
    </div>
  );
}

function Centered({ children }: { children: React.ReactNode }) {
  return (
    <div style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', textAlign: 'center', padding: '32px', color: 'var(--text-primary)' }}>
      {children}
    </div>
  );
}
