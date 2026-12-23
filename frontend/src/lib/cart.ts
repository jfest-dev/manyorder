import type { GuestCheckoutItem, ProductResponse } from './api';
import { resolveSelectedOptions } from './modifiers';

/**
 * The guest cart, refactored for modifiers + per-line notes.
 *
 * A cart line can no longer be identified by product alone: the same product
 * with different modifier choices - or a different per-line note - is a
 * SEPARATE line. Identity is the line *signature* (product id + the sorted set
 * of chosen option ids + the trimmed note). Two adds with the same signature
 * merge (their quantities sum); different signatures stay distinct.
 *
 * Only ids + quantity + note persist - never a price or product snapshot - so
 * everything price/name/stock is always resolved fresh against the live product
 * (see {@link hydrateCart}). The client never trusts or stores a price.
 */

export interface CartItem {
  productId: number;
  quantity: number;
  /** Chosen modifier option ids (order-insensitive; normalized on write). */
  modifierOptionIds: number[];
  /** Per-line note, e.g. "less sugar". Absent/blank = none. */
  notes?: string;
}

/** One resolved modifier choice, for rendering + line pricing. */
export interface SelectedOption {
  groupName: string;
  optionName: string;
  priceDelta: number;
}

/** A cart item hydrated against the live product - everything needed to render. */
export interface CartLine {
  /** Stable line identity (see {@link lineSignature}). Use as the React key. */
  signature: string;
  product: ProductResponse;
  quantity: number;
  modifierOptionIds: number[];
  notes?: string;
  selectedOptions: SelectedOption[];
  /** Base price + chosen modifier deltas. On a sale line this is the sale price. */
  unitPrice: number;
  /** unitPrice * quantity. */
  lineSubtotal: number;
  /** The unit price before any sale: the list base price plus modifier deltas.
   *  Equals unitPrice when the line is not on sale, because modifiers are never
   *  discounted. */
  originalUnitPrice: number;
  /** Money saved on this line by an active sale: (original base minus sale base)
   *  times quantity, never negative. Zero when the line is not on sale. */
  lineSaving: number;
}

/** Dedupe + sort option ids so identity is independent of selection order. */
export function normalizeOptionIds(ids: number[] | null | undefined): number[] {
  if (!ids) return [];
  return Array.from(new Set(ids.filter((n) => Number.isFinite(n)))).sort((a, b) => a - b);
}

export function normalizeNotes(notes: string | null | undefined): string {
  return (notes ?? '').trim();
}

/** The signature that identifies a line: `productId#id,id#note`. */
export function lineSignature(item: {
  productId: number;
  modifierOptionIds?: number[] | null;
  notes?: string | null;
}): string {
  return `${item.productId}#${normalizeOptionIds(item.modifierOptionIds).join(',')}#${normalizeNotes(item.notes)}`;
}

/** Signature of the "plain" line for a product - no modifiers, no note. This is
 *  what the shop quick-add / stepper manages. */
export function plainSignature(productId: number): string {
  return lineSignature({ productId });
}

/**
 * Parse the persisted cart, tolerating older shapes: the pre-modifier
 * `{productId, quantity}` and the original `{product, quantity}` snapshot.
 */
export function parseCart(raw: string | null): CartItem[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .map((l: any) => {
        const notes = typeof l?.notes === 'string' ? l.notes.trim() : '';
        return {
          productId: Number(l?.productId ?? l?.product?.id),
          quantity: Number(l?.quantity) || 0,
          modifierOptionIds: normalizeOptionIds(
            Array.isArray(l?.modifierOptionIds) ? l.modifierOptionIds.map(Number) : [],
          ),
          notes: notes || undefined,
        } as CartItem;
      })
      .filter((it) => Number.isFinite(it.productId) && it.quantity > 0);
  } catch {
    return [];
  }
}

/** Add a line, merging into an existing line with the same signature. */
export function addLine(cart: CartItem[], item: CartItem): CartItem[] {
  const normalized: CartItem = {
    productId: item.productId,
    quantity: item.quantity,
    modifierOptionIds: normalizeOptionIds(item.modifierOptionIds),
    notes: normalizeNotes(item.notes) || undefined,
  };
  const sig = lineSignature(normalized);
  const idx = cart.findIndex((it) => lineSignature(it) === sig);
  if (idx >= 0) {
    return cart.map((it, i) => (i === idx ? { ...it, quantity: it.quantity + normalized.quantity } : it));
  }
  return [...cart, normalized];
}

/** Set a line's quantity by signature; a quantity <= 0 removes it. */
export function setLineQty(cart: CartItem[], signature: string, quantity: number): CartItem[] {
  if (quantity <= 0) return removeLine(cart, signature);
  return cart.map((it) => (lineSignature(it) === signature ? { ...it, quantity } : it));
}

/**
 * Replace the line identified by `oldSignature` with `item` (used when a customer
 * edits a cart line's choices). If the edited line's new signature collides with
 * another existing line, they merge and their quantities sum.
 */
export function updateLine(cart: CartItem[], oldSignature: string, item: CartItem): CartItem[] {
  return addLine(removeLine(cart, oldSignature), item);
}

export function removeLine(cart: CartItem[], signature: string): CartItem[] {
  return cart.filter((it) => lineSignature(it) !== signature);
}

/** Total quantity across every line. */
export function cartCount(cart: CartItem[]): number {
  return cart.reduce((n, it) => n + it.quantity, 0);
}

/**
 * Total quantity across already-resolved lines. Because hydrateCart drops lines
 * whose product no longer exists, counting hydrated lines (rather than the raw
 * cart) keeps the cart-bar count in step with what the cart actually shows - a
 * hard-deleted product can't leave a phantom count.
 */
export function cartLineCount(lines: CartLine[]): number {
  return lines.reduce((n, l) => n + l.quantity, 0);
}

/**
 * Quantities of the PLAIN lines only (no modifiers, no note), keyed by product
 * id - what the shop grid's inline "+"/stepper reflects. Lines that carry
 * modifiers/notes are managed from the cart page, not the shop stepper.
 */
export function plainQuantities(cart: CartItem[]): Record<number, number> {
  const out: Record<number, number> = {};
  for (const it of cart) {
    if (it.modifierOptionIds.length === 0 && !normalizeNotes(it.notes)) {
      out[it.productId] = it.quantity;
    }
  }
  return out;
}

/**
 * Total quantity per product across ALL of its cart lines (regardless of the
 * options chosen), keyed by product id. Drives the shop grid's count badge on
 * modifier products, so a customer can see how many they already have.
 */
export function productTotals(cart: CartItem[]): Record<number, number> {
  const out: Record<number, number> = {};
  for (const it of cart) {
    out[it.productId] = (out[it.productId] ?? 0) + it.quantity;
  }
  return out;
}

/**
 * Self-heal a persisted cart against the live products: drop any chosen option id
 * that no longer exists on its product (e.g. orphaned by a merchant editing that
 * product's modifiers), and merge lines that become identical as a result so two
 * "no options" lines collapse into one. Products the client can't currently see
 * are left untouched. Returns the same reference when nothing changed, so it's a
 * cheap no-op on a healthy cart.
 *
 * Note: with the backend now keeping option ids stable across a save, this only
 * matters for carts orphaned before the fix (or if an option is genuinely
 * removed) - a safety net, not the primary fix.
 */
export function healCart(cart: CartItem[], products: ProductResponse[]): CartItem[] {
  return settleAgainstProducts(cart, products, false);
}

/**
 * Like {@link healCart}, but also DROPS any line whose product is absent from the
 * list. Only safe when the list is a successful, complete storefront load: there an
 * absent product genuinely means "no longer sold", so the line is removed. healCart
 * keeps such lines because its list may be partial or stale (a failed, empty or
 * in-flight fetch); settleCart's caller must know the list is the full live set.
 * Returns the same reference when nothing changed.
 */
export function settleCart(cart: CartItem[], products: ProductResponse[]): CartItem[] {
  return settleAgainstProducts(cart, products, true);
}

/**
 * Shared core for {@link healCart} and {@link settleCart}: heal each line's option
 * ids against its product and merge lines that become identical. `dropMissing`
 * decides the one difference: whether a line whose product is not in the list is
 * dropped (a known-complete load) or kept as-is (a possibly-partial load).
 */
function settleAgainstProducts(
  cart: CartItem[], products: ProductResponse[], dropMissing: boolean,
): CartItem[] {
  const productById = new Map(products.map((p) => [p.id, p]));
  const out: CartItem[] = [];
  let changed = false;
  for (const it of cart) {
    const product = productById.get(it.productId);
    if (!product) {
      if (dropMissing) { changed = true; continue; } // no longer sold -> drop
      out.push(it); // can't see it -> leave as-is
      continue;
    }
    const live = new Set<number>();
    for (const g of product.modifierGroups ?? []) for (const o of g.options) live.add(o.id);
    const surviving = normalizeOptionIds(it.modifierOptionIds.filter((id) => live.has(id)));
    if (surviving.length !== it.modifierOptionIds.length) changed = true;
    const item: CartItem = { ...it, modifierOptionIds: surviving };
    const sig = lineSignature(item);
    const existing = out.find((h) => lineSignature(h) === sig);
    if (existing) { existing.quantity += item.quantity; changed = true; } // merge duplicates
    else out.push(item);
  }
  return changed ? out : cart;
}

/** One product whose cart quantity was clamped to available stock. */
export interface StockAdjustment {
  productId: number;
  name: string;
  /** Combined quantity across the product's lines, before and after. */
  previousQty: number;
  newQty: number;
  /** True when the product dropped to 0 and its line(s) were removed. */
  removed: boolean;
}

export interface ReconcileResult {
  cart: CartItem[];
  adjustments: StockAdjustment[];
}

/**
 * Clamp cart quantities to what's currently in stock, per product (COMBINED
 * across all of that product's lines, since stock is per-product not per-line).
 * Pre-order items are uncapped; products missing from the live list (deleted /
 * unseen) are left untouched, the server checkout is the final guard. A line
 * clamped to 0 is dropped; a product fully dropped is reported as `removed`.
 * Pure: returns a new cart + a per-product description of what changed.
 */
export function reconcileStock(cart: CartItem[], products: ProductResponse[]): ReconcileResult {
  const productById = new Map(products.map((p) => [p.id, p]));
  const allowance = new Map<number, number>(); // remaining stock per product id
  const before = new Map<number, number>();     // combined qty before, per product
  const after = new Map<number, number>();      // combined qty after, per product

  const result: CartItem[] = [];
  for (const it of cart) {
    before.set(it.productId, (before.get(it.productId) ?? 0) + it.quantity);
    const product = productById.get(it.productId);
    if (!product || product.preOrder) {
      result.push(it); // unknown or pre-order → never clamped
      after.set(it.productId, (after.get(it.productId) ?? 0) + it.quantity);
      continue;
    }
    if (!allowance.has(it.productId)) allowance.set(it.productId, Math.max(0, product.stock ?? 0));
    const remaining = allowance.get(it.productId)!;
    const newQty = Math.min(it.quantity, remaining);
    allowance.set(it.productId, remaining - newQty);
    if (newQty > 0) {
      result.push(newQty === it.quantity ? it : { ...it, quantity: newQty });
      after.set(it.productId, (after.get(it.productId) ?? 0) + newQty);
    }
    // newQty === 0 → line dropped (not pushed to result).
  }

  const adjustments: StockAdjustment[] = [];
  for (const [productId, prev] of before) {
    const now = after.get(productId) ?? 0;
    if (now < prev) {
      adjustments.push({
        productId,
        name: productById.get(productId)?.name ?? 'Item',
        previousQty: prev,
        newQty: now,
        removed: now === 0,
      });
    }
  }
  // Nothing clamped → hand back the original cart (stable reference, no re-render).
  return adjustments.length === 0 ? { cart, adjustments } : { cart: result, adjustments };
}

/**
 * Resolve every line against the freshly-fetched products, computing the chosen
 * options + effective unit price + line subtotal. Lines whose product no longer
 * exists are dropped; a chosen option that no longer exists on the product is
 * simply omitted from the price (the backend is the authority at checkout).
 */
export function hydrateCart(cart: CartItem[], products: ProductResponse[]): CartLine[] {
  const lines: CartLine[] = [];
  for (const it of cart) {
    const product = products.find((p) => p.id === it.productId);
    if (!product) continue;

    const { selectedOptions, modifiersTotal } = resolveSelectedOptions(product, it.modifierOptionIds);
    // Effective price honours an active sale; modifiers ride on top. Falls back to
    // the base price for an older response without the field. The server re-prices
    // at checkout, so this is display/estimate only.
    const basePrice = product.effectivePrice ?? product.price;
    const unitPrice = basePrice + modifiersTotal;
    // A sale only ever reduces the base price; the modifier deltas are never
    // discounted, so they sit on top of both the original and the sale price.
    const originalUnitPrice = product.price + modifiersTotal;
    const lineSaving = Math.max(0, (originalUnitPrice - unitPrice) * it.quantity);

    lines.push({
      signature: lineSignature(it),
      product,
      quantity: it.quantity,
      modifierOptionIds: it.modifierOptionIds,
      notes: it.notes,
      selectedOptions,
      unitPrice,
      lineSubtotal: unitPrice * it.quantity,
      originalUnitPrice,
      lineSaving,
    });
  }
  return lines;
}

/** Map a cart line to the checkout payload item (ids + note only, no prices). */
export function cartLineToCheckoutItem(line: CartLine): GuestCheckoutItem {
  return {
    productId: line.product.id,
    quantity: line.quantity,
    ...(line.modifierOptionIds.length ? { modifierOptionIds: line.modifierOptionIds } : {}),
    ...(normalizeNotes(line.notes) ? { notes: normalizeNotes(line.notes) } : {}),
  };
}
