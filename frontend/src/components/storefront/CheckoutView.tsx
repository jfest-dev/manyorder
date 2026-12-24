import { useEffect, useMemo, useRef, useState, type RefObject } from 'react';
import { ArrowLeft, Tag, Clock } from 'lucide-react';
import { formatMoney } from '../../lib/currency';
import { FALLBACK_PAYMENT_OPTIONS } from '../../lib/paymentOptions';
import { formatPreorderReady } from '../../lib/datetime';
import { DEFAULT_DELIVERY_TBC_MESSAGE } from '../../lib/delivery';
import { offerValueLabel, offerScopeWord, offerMinSpendLine, offerExpiry } from '../../lib/offers';
import { reasonText, offerUnmetReasons } from '../../lib/discountReasons';
import { useDebounced } from '../../lib/useDebounced';
import { NoteBlock } from '../NoteBlock';
import {
  storefrontApi, ApiError,
  type PublicStoreResponse, type GuestCheckoutResult, type FulfilmentMethod, type PublicOffer,
  type DiscountReason, type WhatsappPrecheckResult,
} from '../../lib/api';
import type { CartLine } from './storefrontTypes';
import { cartLineToCheckoutItem } from '../../lib/cart';
import { buildWhatsappRequestMessage, generateRefCode, waLink, type WaRequestItem } from '../../lib/whatsapp';
import { WhatsAppIcon } from '../icons/WhatsAppIcon';

interface CheckoutViewProps {
  store: PublicStoreResponse;
  items: CartLine[];
  onBack: () => void;
  onPlaced: (result: GuestCheckoutResult) => void;
  /** Public offers the merchant chose to surface; picked from a sheet and applied
   *  like any code. Empty = the voucher row is hidden entirely. */
  offers?: PublicOffer[];
  /** A line went stale at submit (the server rejected a now-unavailable product):
   *  the parent quietly reloads and re-heals the cart, so the dead line drops and the
   *  rest, and whatever the customer typed, stay. */
  onStaleCart?: () => void;
}

// Each offer-card line stays on one line and ends in an ellipsis when too long.
const OFFER_LINE = { overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } as const;
// The small grey "First order special" pill at the top right of an offer card.
const FIRST_ORDER_PILL = {
  flexShrink: 0, background: 'var(--bg-card-subtle)', color: 'var(--text-secondary)',
  border: '1px solid var(--border-subtle)', borderRadius: 'var(--radius-pill)',
  fontSize: '11px', fontWeight: 600, padding: '2px 8px', whiteSpace: 'nowrap',
} as const;

export function CheckoutView({ store, items, onBack, onPlaced, offers = [], onStaleCart }: CheckoutViewProps) {
  // Buttons/selection controls use the fixed brand colour, not the store theme.
  const accent = 'var(--primary-solid)';
  const currency = store.currency;

  // Persist the in-progress form so navigating back to the cart and returning
  // doesn't wipe what the customer typed. Per store, cleared once the order is placed.
  const formKey = `manyorder_checkout_${store.id}`;
  const saved = useMemo(() => {
    try { return JSON.parse(sessionStorage.getItem(formKey) || '{}'); } catch { return {}; }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [formKey]);

  const [name, setName] = useState<string>(saved.name ?? '');
  const [phone, setPhone] = useState<string>(saved.phone ?? '');
  const [email, setEmail] = useState<string>(saved.email ?? '');
  // The store may offer only pickup or only delivery - restrict the choice
  // accordingly, and default to the sole option when there's just one.
  const allowedFulfilment: FulfilmentMethod[] =
    store.fulfilmentMode === 'PICKUP_ONLY' ? ['PICKUP']
    : store.fulfilmentMode === 'DELIVERY_ONLY' ? ['DELIVERY']
    : ['PICKUP', 'DELIVERY'];
  const [fulfilment, setFulfilment] = useState<FulfilmentMethod>(() => {
    const initial = saved.fulfilment ?? (allowedFulfilment[0]);
    return allowedFulfilment.includes(initial) ? initial : allowedFulfilment[0];
  });
  // Coerce a persisted choice that's no longer allowed (e.g. store switched to delivery-only).
  useEffect(() => {
    if (!allowedFulfilment.includes(fulfilment)) setFulfilment(allowedFulfilment[0]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [store.fulfilmentMode]);
  const [address, setAddress] = useState<string>(saved.address ?? '');
  const [notes, setNotes] = useState<string>(saved.notes ?? '');
  // The payment options the customer may pick depend on the chosen fulfilment:
  // the store's effective list for that type, or today's fixed list when an older
  // store response carries no lists.
  const effectivePayments = useMemo(() => {
    const list = fulfilment === 'DELIVERY' ? store.deliveryPaymentOptions : store.pickupPaymentOptions;
    return list && list.length > 0 ? list : FALLBACK_PAYMENT_OPTIONS;
  }, [fulfilment, store.pickupPaymentOptions, store.deliveryPaymentOptions]);
  const [paymentMethod, setPaymentMethod] = useState<string>(saved.paymentMethod ?? effectivePayments[0]);
  // When the allowed set changes (fulfilment switched), move off a method that is
  // no longer offered to the first one that is.
  useEffect(() => {
    if (!effectivePayments.includes(paymentMethod)) setPaymentMethod(effectivePayments[0]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [effectivePayments]);
  // Optional preferred pickup/delivery time, only used by the WhatsApp request flow.
  const [requestedTime, setRequestedTime] = useState<string>(saved.requestedTime ?? '');

  useEffect(() => {
    sessionStorage.setItem(formKey, JSON.stringify({ name, phone, email, fulfilment, address, notes, paymentMethod, requestedTime }));
  }, [formKey, name, phone, email, fulfilment, address, notes, paymentMethod, requestedTime]);

  const [code, setCode] = useState('');
  const [applied, setApplied] = useState<{ code: string; amount: number; freeDelivery: boolean; deliveryDiscount: number } | null>(null);
  // Every unmet condition for the code the customer just tried (empty when none).
  const [reasons, setReasons] = useState<DiscountReason[]>([]);
  // A one-line notice when an applied code stopped applying after a cart/fulfilment change.
  const [codeNotice, setCodeNotice] = useState<string | null>(null);
  const [checkingCode, setCheckingCode] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  // A non-field error (network, store closed, no WhatsApp number): shown just above the buttons.
  const [error, setError] = useState<string | null>(null);

  // Per-field messages for the required fields. Empty until the first submit attempt,
  // and each one clears as soon as the customer edits that field.
  type FieldKey = 'name' | 'phone' | 'address';
  const [fieldErrors, setFieldErrors] = useState<Partial<Record<FieldKey, string>>>({});
  const clearFieldError = (key: FieldKey) =>
    setFieldErrors((prev) => (prev[key] ? { ...prev, [key]: undefined } : prev));

  const headerRef = useRef<HTMLDivElement>(null);
  const nameRef = useRef<HTMLInputElement>(null);
  const phoneRef = useRef<HTMLInputElement>(null);
  const addressRef = useRef<HTMLTextAreaElement>(null);
  const fieldRefs: Record<FieldKey, RefObject<HTMLElement>> = { name: nameRef, phone: phoneRef, address: addressRef };

  const prefersReducedMotion = () =>
    typeof window !== 'undefined' && typeof window.matchMedia === 'function'
    && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  // Scroll an invalid field into view so it sits just below the sticky header.
  const scrollFieldBelowHeader = (el: HTMLElement) => {
    const headerBottom = headerRef.current ? headerRef.current.getBoundingClientRect().bottom : 0;
    let p = el.parentElement;
    let scroller: HTMLElement | null = null;
    while (p) {
      const oy = getComputedStyle(p).overflowY;
      if ((oy === 'auto' || oy === 'scroll') && p.scrollHeight > p.clientHeight) { scroller = p; break; }
      p = p.parentElement;
    }
    const delta = el.getBoundingClientRect().top - headerBottom - 12;
    const behavior: ScrollBehavior = prefersReducedMotion() ? 'auto' : 'smooth';
    const target: { scrollBy?: (o: ScrollToOptions) => void } = scroller ?? window;
    // Never let a scroll quirk break submission; focusing the field already reveals it.
    try { target.scrollBy?.({ top: delta, behavior }); } catch { /* ignore */ }
  };

  // Shared validation for both buttons. On failure it fills the field messages, then
  // focuses and reveals the first invalid field (name, then phone, then address).
  const validateFields = (): boolean => {
    const errs: Partial<Record<FieldKey, string>> = {};
    if (!name.trim()) errs.name = 'Please enter your name.';
    if (phone.replace(/\D/g, '').length < 7) errs.phone = 'Please enter a valid phone number.';
    if (fulfilment === 'DELIVERY' && !address.trim()) errs.address = 'Please enter a delivery address.';
    setFieldErrors(errs);
    const first = (['name', 'phone', 'address'] as FieldKey[]).find((k) => errs[k]);
    if (first) {
      const el = fieldRefs[first].current;
      if (el) { scrollFieldBelowHeader(el); el.focus({ preventScroll: true }); }
      return false;
    }
    return true;
  };

  const subtotal = useMemo(() => items.reduce((s, l) => s + l.lineSubtotal, 0), [items]);
  // Preview the split: ready (in-stock) vs pre-order lines. Two non-empty groups
  // means the checkout will produce two separate orders.
  const readyLines = useMemo(() => items.filter((l) => !l.product.preOrder), [items]);
  const preorderLines = useMemo(() => items.filter((l) => l.product.preOrder), [items]);
  const willSplit = readyLines.length > 0 && preorderLines.length > 0;
  const discount = applied?.amount ?? 0;

  // Delivery fee: unset (not configured) → "to be confirmed" (estimate); a set
  // fee is waived at/above the free-delivery threshold; explicit 0 = free.
  const isDelivery = fulfilment === 'DELIVERY';
  const deliveryPending = isDelivery && !store.deliveryFeeConfigured;
  const freeByThreshold = isDelivery && store.deliveryFeeConfigured
    && store.freeDeliveryThreshold != null && subtotal >= store.freeDeliveryThreshold;
  const deliveryFee = (isDelivery && store.deliveryFeeConfigured && !freeByThreshold)
    ? (store.deliveryFee ?? 0) : 0;
  // A delivery voucher discounts the (gross) delivery fee: the server returns the
  // amount off (full for FREE_DELIVERY, partial for a %/fixed delivery code), and
  // `freeDelivery` says which label to show - never inferred from the net reaching 0.
  const freeDelivery = applied?.freeDelivery ?? false;
  const deliveryWaived = applied?.deliveryDiscount ?? 0;
  const total = Math.max(0, subtotal + deliveryFee - discount - deliveryWaived);
  // The product sale savings on the lines (sum of the same per-line figures shown).
  const saleSaving = useMemo(() => items.reduce((s, l) => s + l.lineSaving, 0), [items]);
  // One combined savings figure: product sale savings, plus the applied code amount,
  // plus any delivery discount. Delivery is left out while the fee is still to be
  // confirmed, since there is no known fee to have saved against.
  const youSave = saleSaving + discount + (deliveryPending ? 0 : deliveryWaived);

  // The cart as the server sees it; a stable signature drives re-evaluation of an
  // applied code whenever the cart changes (add/remove/quantity/modifiers).
  const checkoutItems = useMemo(() => items.map(cartLineToCheckoutItem), [items]);
  const itemsSignature = useMemo(() => JSON.stringify(checkoutItems), [checkoutItems]);
  const cartProductIds = useMemo(() => items.map((l) => l.product.id), [items]);

  // --- WhatsApp request flow (a lead; tapping it never creates an order) ----------
  const appCheckout = store.appCheckoutEnabled !== false; // default on
  const whatsappCheckout = store.whatsappCheckoutEnabled === true;

  // Read-only pre-check (reserves nothing), debounced as the cart/fulfilment change, so
  // the WhatsApp button reflects the store's real availability + estimate before the tap.
  const [precheck, setPrecheck] = useState<WhatsappPrecheckResult | null>(null);
  const precheckTrigger = useDebounced(`${itemsSignature}|${fulfilment}`, 350);
  useEffect(() => {
    if (!whatsappCheckout || items.length === 0) { setPrecheck(null); return; }
    let cancelled = false;
    storefrontApi.whatsappRequestPrecheck({ merchantId: store.id, fulfilmentMethod: fulfilment, items: checkoutItems })
      .then((r) => { if (!cancelled) setPrecheck(r); })
      .catch(() => { if (!cancelled) setPrecheck(null); });
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [whatsappCheckout, precheckTrigger]);

  const applyCode = async (raw?: string) => {
    const entered = (raw ?? code).trim();
    if (!entered) return;
    setCheckingCode(true);
    setReasons([]);
    setCodeNotice(null);
    try {
      // Send the cart items (not a subtotal) so the server prices them and a
      // product-specific code is measured against exactly its matching lines.
      // Evaluate (not validate): a 200 with every unmet condition, so all reasons
      // show at once rather than one-at-a-time rejections.
      const res = await storefrontApi.evaluateDiscount({
        merchantId: store.id,
        code: entered,
        fulfilmentMethod: fulfilment,
        // Forward the entered contact so a first-order-only code previews against
        // real history; blank is tolerated (assumed first-order, enforced at submit).
        customerPhone: phone.trim() || undefined,
        customerEmail: email.trim() || undefined,
        items: checkoutItems,
      });
      if (res.status === 'APPLIED') {
        setApplied({ code: res.code ?? entered, amount: res.discountAmount, freeDelivery: res.freeDelivery, deliveryDiscount: res.deliveryDiscount });
        setReasons([]);
      } else {
        setApplied(null);
        // INVALID carries no reasons; show the single "isn't valid" line.
        setReasons(res.reasons.length > 0 ? res.reasons : [{ code: 'INVALID', amount: null, productName: null }]);
      }
    } catch {
      // Network/unexpected error - treat as not applicable, show the generic line.
      setApplied(null);
      setReasons([{ code: 'INVALID', amount: null, productName: null }]);
    } finally {
      setCheckingCode(false);
    }
  };

  const clearCode = () => { setApplied(null); setCode(''); setReasons([]); setCodeNotice(null); };

  // Re-evaluate the applied code when the cart or fulfilment changes. If it stops
  // applying (e.g. the subtotal drops below the minimum, or the customer switches
  // to pickup with a delivery code), drop it and say why - the server is still the
  // final check at submit, this just keeps the shown total honest. Depends on the
  // code STRING (not the applied object) so refreshing its amount can't loop, and on
  // a DEBOUNCED cart/fulfilment signature so a burst of quick changes sends one
  // request at the end, not one per change (the evaluate endpoint is rate limited).
  const appliedCode = applied?.code ?? null;
  const evalTrigger = useDebounced(`${itemsSignature}|${fulfilment}`, 350);
  useEffect(() => {
    if (!appliedCode) return;
    let cancelled = false;
    (async () => {
      try {
        const res = await storefrontApi.evaluateDiscount({
          merchantId: store.id,
          code: appliedCode,
          fulfilmentMethod: fulfilment,
          customerPhone: phone.trim() || undefined,
          customerEmail: email.trim() || undefined,
          items: checkoutItems,
        });
        if (cancelled) return;
        if (res.status === 'APPLIED') {
          setApplied({ code: res.code ?? appliedCode, amount: res.discountAmount, freeDelivery: res.freeDelivery, deliveryDiscount: res.deliveryDiscount });
          setCodeNotice(null);
        } else {
          setApplied(null);
          const why = res.reasons.map((r) => reasonText(r, currency)).join('. ');
          setCodeNotice(`${appliedCode} no longer applies${why ? `: ${why}` : ''}.`);
        }
      } catch { /* leave the applied code as-is; submit re-checks */ }
    })();
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [appliedCode, evalTrigger]);

  // Tap a public offer to apply it like any code (validated the same way, no typing).
  const applyOffer = (o: PublicOffer) => {
    setCode(o.code);
    applyCode(o.code);
  };


  const submit = async () => {
    setError(null);
    if (!validateFields()) return;

    setSubmitting(true);
    try {
      const result = await storefrontApi.checkout({
        merchantId: store.id,
        customerName: name.trim(),
        customerPhone: phone.trim(),
        customerEmail: email.trim() || undefined,
        fulfilmentMethod: fulfilment,
        deliveryAddress: fulfilment === 'DELIVERY' ? address.trim() : undefined,
        notes: notes.trim() || undefined,
        paymentMethod,
        discountCode: applied?.code,
        items: items.map(cartLineToCheckoutItem),
      });
      sessionStorage.removeItem(formKey); // order placed - don't restore the stale form
      onPlaced(result);
    } catch (e) {
      // A product can go unavailable between loading the shop and submitting: show the
      // server's message, ask the parent to quietly reload and re-heal (dropping the
      // dead line), and keep the customer here with the rest of the cart and every
      // field they typed. Any other error: surface it and let them retry.
      if (e instanceof ApiError && e.code === 'PRODUCT_UNAVAILABLE') {
        setError(e.message);
        onStaleCart?.();
      } else {
        setError(e instanceof ApiError ? e.message : 'Could not place your order. Please try again.');
      }
      setSubmitting(false);
    }
  };

  /**
   * SYNCHRONOUS handler: build the message and open wa.me in the SAME user gesture, with
   * no await before it, so iOS Safari does not block the navigation. The save is fired in
   * the background right after (keepalive/sendBeacon) and never awaited, if it fails,
   * WhatsApp still opens. Tapping this never creates an order.
   */
  const submitWhatsapp = () => {
    setError(null);
    if (!validateFields()) return;
    if (precheck && !precheck.ok) { setError(precheck.reasons[0] ?? "This order can't be placed right now."); return; }

    const refCode = generateRefCode();
    const waItems: WaRequestItem[] = items.map((l) => ({
      quantity: l.quantity,
      productName: l.product.name,
      modifiers: l.selectedOptions.map((o) => ({ optionName: o.optionName })),
      notes: l.notes,
    }));
    const estimate = precheck?.ok ? precheck.total : subtotal;
    const message = buildWhatsappRequestMessage({
      shopName: store.name, items: waItems, totalEstimate: estimate, currency,
      customerName: name.trim(), customerPhone: phone.trim(), fulfilment,
      address: fulfilment === 'DELIVERY' ? address.trim() : null,
      requestedTime: requestedTime.trim() || null, notes: notes.trim() || null, refCode,
    });
    const url = waLink(store.phoneNumber, message);
    if (!url) { setError('This store has no WhatsApp number.'); return; }

    // Open FIRST, synchronously, in this gesture. A blocked popup falls back to same-tab.
    const win = window.open(url, '_blank');
    if (!win) window.location.href = url;

    // Background save in the same handler, not awaited, never throws.
    storefrontApi.whatsappRequestBeacon(store.slug, {
      refCode, customerName: name.trim(), customerPhone: phone.trim(),
      fulfilmentMethod: fulfilment,
      deliveryAddress: fulfilment === 'DELIVERY' ? address.trim() : undefined,
      notes: notes.trim() || undefined, requestedTime: requestedTime.trim() || undefined,
      items: checkoutItems,
    });
    sessionStorage.removeItem(formKey);
  };

  const labelStyle = { fontSize: '12px', fontWeight: 600, color: 'var(--text-secondary)', display: 'block', marginBottom: '6px' } as const;
  const inputStyle = { width: '100%', height: '42px', padding: '0 12px', border: '1px solid var(--border-subtle)', borderRadius: 'var(--radius-field)', background: 'white', fontSize: '14px', outline: 'none' } as const;
  // An invalid field keeps its radius but takes a red outline.
  const fieldStyle = (invalid: boolean) => (invalid ? { ...inputStyle, border: '1px solid #DC2626' } : inputStyle);
  const errMsgStyle = { fontSize: '12px', fontWeight: 600, color: '#B91C1C', margin: '6px 0 0' } as const;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', minHeight: '100%', background: 'var(--bg-app)' }}>
      <div ref={headerRef} style={{ position: 'sticky', top: 0, zIndex: 20, padding: '12px 16px', background: 'white', borderBottom: '1px solid var(--border-subtle)', display: 'flex', alignItems: 'center', gap: '10px' }}>
        <button onClick={onBack} aria-label="Back" style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--text-secondary)', display: 'flex' }}><ArrowLeft size={20} /></button>
        <h1 style={{ fontSize: '16px', fontWeight: 700, margin: 0 }}>Checkout</h1>
      </div>

      <div style={{ flex: 1, padding: '16px', display: 'flex', flexDirection: 'column', gap: '16px' }}>
        {/* Contact */}
        <section style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
          <div>
            <label style={labelStyle} htmlFor="co-name">Name *</label>
            <input id="co-name" ref={nameRef} style={fieldStyle(!!fieldErrors.name)}
              aria-invalid={fieldErrors.name ? true : undefined} aria-describedby={fieldErrors.name ? 'co-name-err' : undefined}
              value={name} onChange={(e) => { setName(e.target.value); clearFieldError('name'); }} placeholder="Your name" />
            {fieldErrors.name && <p id="co-name-err" style={errMsgStyle}>{fieldErrors.name}</p>}
          </div>
          <div>
            <label style={labelStyle} htmlFor="co-phone">Phone *</label>
            <input id="co-phone" ref={phoneRef} style={fieldStyle(!!fieldErrors.phone)} type="tel" inputMode="tel"
              aria-invalid={fieldErrors.phone ? true : undefined} aria-describedby={fieldErrors.phone ? 'co-phone-err' : undefined}
              value={phone} onChange={(e) => { setPhone(e.target.value.replace(/[^\d+\-\s]/g, '')); clearFieldError('phone'); }} placeholder="8123 4567" />
            {fieldErrors.phone && <p id="co-phone-err" style={errMsgStyle}>{fieldErrors.phone}</p>}
          </div>
          <div><label style={labelStyle}>Email (optional)</label><input style={inputStyle} value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" /></div>
          {whatsappCheckout && (
            <div><label style={labelStyle}>Preferred time (optional)</label><input style={inputStyle} value={requestedTime} onChange={(e) => setRequestedTime(e.target.value)} placeholder="e.g. Today 5pm" /></div>
          )}
        </section>

        {/* Fulfilment */}
        <section>
          <label style={labelStyle}>How would you like to get it?</label>
          {allowedFulfilment.length > 1 ? (
            <div style={{ display: 'flex', gap: '8px' }}>
              {allowedFulfilment.map((m) => {
                const on = fulfilment === m;
                return (
                  <button key={m} onClick={() => setFulfilment(m)}
                    style={{ flex: 1, height: '42px', borderRadius: 'var(--radius-field)', cursor: 'pointer', fontSize: '13px', fontWeight: on ? 600 : 500,
                      border: on ? `1px solid ${accent}` : '1px solid var(--border-subtle)', background: on ? accent : 'white', color: on ? 'white' : 'var(--text-secondary)' }}>
                    {m === 'PICKUP' ? 'Pickup' : 'Delivery'}
                  </button>
                );
              })}
            </div>
          ) : (
            <div style={{ height: '42px', borderRadius: 'var(--radius-field)', border: `1px solid ${accent}`, background: accent, color: 'white', fontSize: '13px', fontWeight: 600, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              {fulfilment === 'PICKUP' ? 'Pickup only' : 'Delivery only'}
            </div>
          )}
          {fulfilment === 'DELIVERY' && (
            <div style={{ marginTop: '10px' }}>
              <label style={labelStyle} htmlFor="co-address">Delivery address *</label>
              <textarea id="co-address" ref={addressRef} style={{ ...fieldStyle(!!fieldErrors.address), height: '64px', padding: '10px 12px', resize: 'vertical' }}
                aria-invalid={fieldErrors.address ? true : undefined} aria-describedby={fieldErrors.address ? 'co-address-err' : undefined}
                value={address} onChange={(e) => { setAddress(e.target.value); clearFieldError('address'); }} placeholder="Unit, street, postal code" />
              {fieldErrors.address && <p id="co-address-err" style={errMsgStyle}>{fieldErrors.address}</p>}
            </div>
          )}
        </section>

        {/* Notes */}
        <section>
          <label style={labelStyle}>Notes (optional)</label>
          <textarea style={{ ...inputStyle, height: '72px', padding: '10px 12px', lineHeight: 1.5, resize: 'vertical' }} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Any special requests?" />
        </section>

        {/* Payment method */}
        <section>
          <label style={labelStyle}>Payment method</label>
          <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
            {effectivePayments.map((m) => {
              const on = paymentMethod === m;
              return (
                <button key={m} onClick={() => setPaymentMethod(m)}
                  style={{ flex: '1 1 30%', height: '40px', borderRadius: 'var(--radius-field)', cursor: 'pointer', fontSize: '12.5px', fontWeight: on ? 600 : 500,
                    border: on ? `1px solid ${accent}` : '1px solid var(--border-subtle)', background: on ? accent : 'white', color: on ? 'white' : 'var(--text-secondary)' }}>
                  {m}
                </button>
              );
            })}
          </div>
          {store.paymentInstruction && (
            <div style={{ background: 'white', border: '1px solid var(--border-subtle)', borderRadius: 'var(--radius-field)', padding: '12px', marginTop: '10px' }}>
              <NoteBlock label="How to pay">{store.paymentInstruction}</NoteBlock>
            </div>
          )}
        </section>

        {/* Promo code */}
        <section>
          <label style={labelStyle}>Promo code</label>
          {applied ? (
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', background: '#ECFDF5', border: '1px solid #A7F3D0', borderRadius: 'var(--radius-field)', padding: '10px 12px' }}>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', fontSize: '13px', color: '#065F46', fontWeight: 600 }}>
                <Tag size={14} /> {applied.code} applied
              </span>
              <button onClick={clearCode} style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#065F46', fontSize: '12px', textDecoration: 'underline' }}>Remove</button>
            </div>
          ) : (
            <div style={{ display: 'flex', gap: '8px' }}>
              <input style={inputStyle} value={code} onChange={(e) => setCode(e.target.value)} placeholder="Enter code" onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); applyCode(); } }} />
              <button onClick={() => applyCode()} disabled={checkingCode || !code.trim()}
                style={{ flexShrink: 0, padding: '0 16px', borderRadius: 'var(--radius-field)', border: '1px solid var(--border-subtle)', background: 'white', cursor: checkingCode || !code.trim() ? 'not-allowed' : 'pointer', fontSize: '13px', fontWeight: 600 }}>
                {checkingCode ? '…' : 'Apply'}
              </button>
            </div>
          )}
          {codeNotice && <p style={{ fontSize: '12px', color: '#92400E', marginTop: '6px' }}>{codeNotice}</p>}
          {reasons.length > 0 && (
            <div style={{ marginTop: '6px', display: 'flex', flexDirection: 'column', gap: '2px' }}>
              {reasons.map((r, i) => (
                <p key={`${r.code}-${i}`} style={{ fontSize: '12px', color: '#B91C1C', margin: 0 }}>{reasonText(r, currency)}</p>
              ))}
            </div>
          )}

          {/* Available offers: the store's public codes, shown inline right under the
              promo field. Tap Apply to apply one (validated like any code, no typing).
              Hidden entirely when the store has none. */}
          {offers.length > 0 && (
            <div style={{ marginTop: '12px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '8px' }}>
                <Tag size={14} style={{ color: accent }} />
                <span style={{ fontSize: '13px', fontWeight: 700 }}>Available offers</span>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                {offers.map((o) => {
                  // Fixed four-line template (value, name or scope word, minimum, expiry)
                  // with Apply on the right. No tap to open.
                  const line2 = o.name && o.name.trim() ? o.name : offerScopeWord(o);
                  const isApplied = applied?.code?.toUpperCase() === o.code.toUpperCase();
                  // Why this offer doesn't apply to the current cart (min spend,
                  // pickup vs delivery-only, missing product). Re-computed every
                  // render, so it tracks cart/fulfilment changes live.
                  const unmet = isApplied ? [] : offerUnmetReasons(o, { subtotal, delivery: isDelivery, productIds: cartProductIds });
                  const blocked = unmet.length > 0;
                  return (
                    <div key={o.code} style={{ border: '1px solid var(--border-subtle)', borderRadius: 'var(--radius-field)', padding: '10px' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                        <div style={{ minWidth: 0, flex: 1 }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                            <span style={{ ...OFFER_LINE, minWidth: 0, flex: 1, fontSize: '13px', fontWeight: 700 }}>{offerValueLabel(o, currency)}</span>
                            {o.firstOrderOnly && <span style={FIRST_ORDER_PILL}>First order special</span>}
                          </div>
                          <div style={{ ...OFFER_LINE, fontSize: '12px', fontWeight: 600, marginTop: '2px' }}>{line2}</div>
                          <div style={{ ...OFFER_LINE, fontSize: '12px', color: 'var(--text-muted)', marginTop: '2px' }}>{offerMinSpendLine(o, currency)}</div>
                          <div style={{ ...OFFER_LINE, fontSize: '12px', color: 'var(--text-muted)', marginTop: '2px' }}>{offerExpiry(o) || 'No expiry'}</div>
                        </div>
                        <button
                          onClick={() => applyOffer(o)}
                          disabled={checkingCode || isApplied || blocked}
                          style={{ flexShrink: 0, padding: '0 14px', height: '34px', borderRadius: '8px', border: 'none', cursor: checkingCode || isApplied || blocked ? 'default' : 'pointer', background: isApplied ? 'var(--border-subtle)' : blocked ? 'var(--border-subtle)' : accent, color: isApplied || blocked ? 'var(--text-secondary)' : 'white', fontSize: '13px', fontWeight: 600 }}
                        >
                          {isApplied ? 'Applied' : 'Apply'}
                        </button>
                      </div>
                      {/* Why it can't be applied yet, under the card (greyed, always visible). */}
                      {blocked && (
                        <div style={{ marginTop: '6px', display: 'flex', flexDirection: 'column', gap: '1px' }}>
                          {unmet.map((r, i) => (
                            <span key={`${r.code}-${i}`} className="text-xs" style={{ color: 'var(--text-muted)' }}>{reasonText(r, currency)}</span>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </section>

        {/* Split preview - a mixed cart becomes two orders. */}
        {willSplit && (
          <section style={{ background: 'white', border: '1px solid var(--border-subtle)', borderRadius: 'var(--card-radius)', boxShadow: 'var(--shadow-card)', padding: '14px' }}>
            <div style={{ display: 'flex', gap: '8px', alignItems: 'flex-start', fontSize: '12px', color: '#92400E', background: '#FEF3C7', borderRadius: '8px', padding: '8px 10px', marginBottom: '12px' }}>
              <Clock size={14} style={{ flexShrink: 0, marginTop: '1px' }} />
              <span>This checkout will be placed as <strong>2 separate orders</strong>. Your ready items and your pre-order items are fulfilled at different times.</span>
            </div>
            <SplitGroup title="Ready now" lines={readyLines} currency={currency} />
            <div style={{ height: '10px' }} />
            <SplitGroup title="Pre-order" lines={preorderLines} currency={currency} showReady />
          </section>
        )}

        {/* Summary */}
        <section style={{ background: 'white', border: '1px solid var(--border-subtle)', borderRadius: 'var(--card-radius)', boxShadow: 'var(--shadow-card)', padding: '14px' }}>
          {/* An unsplit order has no item list of its own (the split view carries its
              own two lists), so list the ordered items here, above the money rows. */}
          {!willSplit && (
            <>
              <SplitGroup title="Your order" lines={items} currency={currency} />
              <div style={{ borderTop: '1px solid var(--border-subtle)', margin: '10px 0' }} />
            </>
          )}
          <Row label="Subtotal" value={formatMoney(subtotal, currency)} />
          {isDelivery && (
            freeDelivery
              ? (deliveryFee > 0
                  ? <Row label="Delivery fee" value={formatMoney(deliveryFee, currency)} />
                  : <Row label="Delivery fee" value="Free" accent="#065F46" />)
              : deliveryPending
                ? <Row label="Delivery fee" value="To be confirmed" accent="#92400E" />
                : freeByThreshold
                  ? <Row label="Delivery fee" value="Free" accent="#065F46" />
                  : deliveryFee > 0 && <Row label="Delivery fee" value={formatMoney(deliveryFee, currency)} />
          )}
          {discount > 0 && <Row label={`Discount (${applied?.code})`} value={`− ${formatMoney(discount, currency)}`} accent="#065F46" />}
          {deliveryWaived > 0 && <Row label={`${freeDelivery ? 'Free delivery' : 'Delivery discount'} (${applied?.code})`} value={`− ${formatMoney(deliveryWaived, currency)}`} accent="#065F46" />}
          <div style={{ borderTop: '1px solid var(--border-subtle)', marginTop: '8px', paddingTop: '8px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '10px', fontSize: '15px', marginBottom: '4px' }}>
              <span style={{ color: 'var(--text-secondary)', fontWeight: 700, minWidth: 0 }}>{deliveryPending && !freeDelivery ? 'Estimated total' : 'Total'}</span>
              <span style={{ display: 'inline-flex', flexDirection: 'column', alignItems: 'flex-end', gap: '2px', whiteSpace: 'nowrap', flexShrink: 0 }}>
                <span style={{ color: 'var(--text-primary)', fontWeight: 700 }}>{formatMoney(total, currency)}</span>
                {youSave > 0 && (
                  <span style={{ color: 'var(--text-muted)', textDecoration: 'line-through', fontWeight: 400, fontSize: '13px' }}>{formatMoney(total + youSave, currency)}</span>
                )}
              </span>
            </div>
          </div>
          {youSave > 0 && (
            <p className="text-small" style={{ color: '#DC2626', margin: '8px 0 0', textAlign: 'left' }}>
              You save {formatMoney(youSave, currency)} on this order
            </p>
          )}
          {deliveryPending && !freeDelivery && (
            <div style={{ marginTop: '8px', background: '#FFFBEB', border: '1px solid #FDE68A', borderRadius: '8px', padding: '8px 10px' }}>
              <p style={{ fontSize: '12px', color: '#92400E', margin: 0, lineHeight: 1.45 }}>
                {store.deliveryToBeConfirmedMessage?.trim() || DEFAULT_DELIVERY_TBC_MESSAGE}
              </p>
            </div>
          )}
        </section>

      </div>

      <div style={{ position: 'sticky', bottom: 0, padding: '16px', background: 'white', borderTop: '1px solid var(--border-subtle)', display: 'flex', flexDirection: 'column', gap: '10px' }}>
        {error && <p role="alert" style={{ fontSize: '13px', fontWeight: 600, color: '#B91C1C', margin: 0 }}>{error}</p>}
        {appCheckout && (
          <button onClick={submit} disabled={submitting}
            style={{ width: '100%', height: '48px', borderRadius: '12px', border: 'none', cursor: submitting ? 'not-allowed' : 'pointer', background: 'var(--primary-solid)', color: 'white', fontSize: '15px', fontWeight: 700, opacity: submitting ? 0.7 : 1 }}>
            {submitting ? 'Placing order…' : `Place order · ${formatMoney(total, currency)}${deliveryPending ? ' (est.)' : ''}`}
          </button>
        )}
        {whatsappCheckout && (
          <>
            <button onClick={submitWhatsapp} disabled={!!precheck && !precheck.ok}
              style={{ width: '100%', height: '48px', borderRadius: '12px', border: '1.5px solid #25D366',
                cursor: (precheck && !precheck.ok) ? 'not-allowed' : 'pointer',
                background: 'white', color: '#075E54', fontSize: '15px', fontWeight: 700,
                opacity: (precheck && !precheck.ok) ? 0.6 : 1,
                display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px' }}>
              <WhatsAppIcon size={18} color="#075E54" />
              {`Order on WhatsApp · ${formatMoney(precheck?.ok ? precheck.total : subtotal, currency)}`}
            </button>
            {precheck && !precheck.ok && precheck.reasons.length > 0 && (
              <p style={{ fontSize: '12px', color: '#B91C1C', margin: 0 }}>{precheck.reasons[0]}</p>
            )}
            <p style={{ fontSize: '12px', color: 'var(--text-secondary)', margin: 0, textAlign: 'center', lineHeight: 1.4 }}>
              We open WhatsApp with your order. The shop keeps these details to follow up.
            </p>
          </>
        )}
      </div>
    </div>
  );
}

function SplitGroup({ title, lines, currency, showReady }: { title: string; lines: CartLine[]; currency: string; showReady?: boolean }) {
  return (
    <div>
      <div style={{ fontSize: '11px', fontWeight: 700, letterSpacing: '0.03em', textTransform: 'uppercase', color: 'var(--text-muted)', marginBottom: '6px' }}>{title}</div>
      {lines.map((l) => {
        const ready = showReady
          ? formatPreorderReady(l.product.preOrderReadyDate, l.product.preOrderReadyTimeStart, l.product.preOrderReadyTimeEnd)
          : null;
        return (
          <div key={l.signature} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', fontSize: '13px', marginBottom: '4px', gap: '10px' }}>
            <span style={{ color: 'var(--text-secondary)', minWidth: 0 }}>
              {l.quantity} × {l.product.name}
              {ready && <span style={{ color: 'var(--text-muted)', fontSize: '11px' }}> · ready {ready}</span>}
              {l.selectedOptions.length > 0 && (
                <span style={{ color: 'var(--text-muted)', fontSize: '11px' }}> · {l.selectedOptions.map((o) => o.optionName).join(', ')}</span>
              )}
              {l.notes && <span style={{ color: 'var(--text-muted)', fontSize: '11px', fontStyle: 'italic' }}> · “{l.notes}”</span>}
            </span>
            {l.lineSaving > 0 ? (
              <span style={{ whiteSpace: 'nowrap', display: 'inline-flex', flexDirection: 'column', alignItems: 'flex-end', gap: '2px', flexShrink: 0 }}>
                <span style={{ color: '#DC2626' }}>{formatMoney(l.lineSubtotal, currency)}</span>
                <span style={{ color: 'var(--text-muted)', textDecoration: 'line-through' }}>{formatMoney(l.originalUnitPrice * l.quantity, currency)}</span>
              </span>
            ) : (
              <span style={{ whiteSpace: 'nowrap', flexShrink: 0 }}>{formatMoney(l.lineSubtotal, currency)}</span>
            )}
          </div>
        );
      })}
    </div>
  );
}

function Row({ label, value, bold, accent }: { label: string; value: string; bold?: boolean; accent?: string }) {
  return (
    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: bold ? '15px' : '13px', marginBottom: '4px' }}>
      <span style={{ color: accent || 'var(--text-secondary)', fontWeight: bold ? 700 : 400 }}>{label}</span>
      <span style={{ color: accent || 'var(--text-primary)', fontWeight: bold ? 700 : 500 }}>{value}</span>
    </div>
  );
}
