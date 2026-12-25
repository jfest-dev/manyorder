import { useEffect, useState } from 'react';
import { CheckCircle2 } from 'lucide-react';
import { WhatsAppIcon } from '../icons/WhatsAppIcon';
import { formatMoney } from '../../lib/currency';
import { orderSummaryLines, waLink, whatsappCustomerMessage, type WaOrderSection } from '../../lib/whatsapp';
import { copyText } from '../../lib/copyText';
import { OrderProgress, CancelledNotice, isCancelled } from './OrderProgress';
import { storefrontApi } from '../../lib/api';
import type { PublicStoreResponse, GuestCheckoutResult, GuestCheckoutOrderSummary } from '../../lib/api';

interface OrderConfirmationViewProps {
  result: GuestCheckoutResult;
  store: PublicStoreResponse;
  onBackToShop: () => void;
  /** Heading over the receipt - "Order placed!" post-checkout, "Your order" on recall/lookup. */
  heading?: string;
}

function kindLabel(kind: GuestCheckoutOrderSummary['kind']): string | null {
  return kind === 'READY' ? 'Ready now' : kind === 'PREORDER' ? 'Pre-order' : null;
}

/**
 * The per-order list, tolerating a response that omits `orders` (e.g. an older
 * backend) by synthesizing one STANDARD order from the top-level fields - so a
 * shape mismatch degrades gracefully instead of crashing.
 */
function resolveOrders(result: GuestCheckoutResult): GuestCheckoutOrderSummary[] {
  if (result.orders && result.orders.length > 0) return result.orders;
  return [{
    orderId: result.orderId,
    kind: 'STANDARD',
    orderStatus: result.orderStatus,
    paymentStatus: result.paymentStatus,
    subtotal: result.subtotal,
    deliveryFee: result.deliveryFee,
    discountAmount: result.discountAmount,
    deliveryDiscount: result.deliveryDiscount,
    freeDelivery: result.freeDelivery,
    totalAmount: result.totalAmount,
    items: result.items ?? [],
  }];
}

/**
 * Build the wa.me handoff message. The order is already saved - this is a relay.
 * A split checkout lists each order as its own section, then one combined total.
 */
function whatsappUrl(result: GuestCheckoutResult, store: PublicStoreResponse): string | null {
  const sections: WaOrderSection[] = resolveOrders(result).map((o) => ({
    orderId: o.orderId,
    label: kindLabel(o.kind),
    items: o.items,
    subtotal: o.subtotal,
    deliveryFee: o.deliveryFee,
    discountAmount: o.discountAmount,
    deliveryDiscount: o.deliveryDiscount,
    totalAmount: o.totalAmount,
  }));
  // First line follows the order status (so a later lookup of a ready, completed
  // or cancelled order reads right); the summary below is unchanged.
  const lines = [whatsappCustomerMessage({
    storeName: result.storeName,
    orderType: result.fulfilmentMethod,
    orders: resolveOrders(result).map((o) => ({ number: o.orderId, status: o.orderStatus, paymentStatus: o.paymentStatus })),
  }), ''];
  lines.push(...orderSummaryLines(sections, store.currency, {
    subtotal: result.subtotal,
    deliveryFee: result.deliveryFee,
    deliveryFeePending: result.deliveryFeePending,
    discountAmount: result.discountAmount,
    deliveryDiscount: result.deliveryDiscount,
    freeDelivery: result.freeDelivery,
    discountCode: result.discountCode,
    totalAmount: result.totalAmount,
  }));
  lines.push('');
  lines.push(`Fulfilment: ${result.fulfilmentMethod === 'DELIVERY' ? 'Delivery' : 'Pickup'}`);
  if (result.fulfilmentMethod === 'DELIVERY' && result.deliveryAddress) lines.push(`Address: ${result.deliveryAddress}`);
  if (result.paymentMethod) lines.push(`Payment: ${result.paymentMethod}`);
  lines.push(`Name: ${result.customerName}`);

  return waLink(result.storePhone || store.phoneNumber, lines.join('\n'));
}

export function OrderConfirmationView({ result, store, onBackToShop, heading = 'Order placed!' }: OrderConfirmationViewProps) {
  const accent = 'var(--primary-solid)'; // brand-black button, not the store theme
  const currency = store.currency;
  const waUrl = whatsappUrl(result, store);
  const orders = resolveOrders(result);
  const split = orders.length > 1;

  const orderNumbers = orders.map((o) => `#${o.orderId}`).join(split ? ' and ' : '');
  const delivery = result.fulfilmentMethod === 'DELIVERY';

  // Live status per order: drawn at once from the checkout result, then refreshed
  // from the tracking endpoint (when there is a token) every 60 seconds.
  const [liveStatus, setLiveStatus] = useState<Record<number, string>>(
    () => Object.fromEntries(orders.map((o) => [o.orderId, o.orderStatus])),
  );
  useEffect(() => {
    const token = result.trackingToken;
    if (!token) return;
    let cancelled = false;
    const refresh = async () => {
      try {
        const res = await storefrontApi.trackOrder(token);
        if (cancelled) return;
        setLiveStatus((prev) => {
          const next = { ...prev };
          for (const o of res.orders) next[o.orderNumber] = o.status;
          return next;
        });
      } catch {
        /* keep the last known status: a failed refresh shows nothing scary */
      }
    };
    const id = window.setInterval(refresh, 60_000);
    return () => { cancelled = true; window.clearInterval(id); };
  }, [result.trackingToken]);

  // Private tracking link, built from the current site address (works on localhost and live).
  const trackingUrl = result.trackingToken ? `${window.location.origin}/track/${result.trackingToken}` : null;
  const [copyState, setCopyState] = useState<'idle' | 'done' | 'failed'>('idle');
  const copyTrackingLink = async () => {
    if (!trackingUrl) return;
    const ok = await copyText(trackingUrl);
    setCopyState(ok ? 'done' : 'failed');
    window.setTimeout(() => setCopyState('idle'), 1500);
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', minHeight: '100%', background: 'var(--bg-app)' }}>
      <div style={{ padding: '32px 16px 20px', textAlign: 'center', background: 'white', borderBottom: '1px solid var(--border-subtle)' }}>
        <CheckCircle2 size={48} style={{ color: '#059669', marginBottom: '10px' }} />
        <h1 style={{ fontSize: '20px', fontWeight: 700, margin: 0 }}>{heading}</h1>
        <p style={{ fontSize: '13px', color: 'var(--text-secondary)', marginTop: '6px' }}>{result.storeName}</p>

        {/* Prominent, copyable order number(s) - the one thing a customer must keep. */}
        <div style={{ marginTop: '16px', display: 'inline-flex', flexDirection: 'column', alignItems: 'center', gap: '8px', background: '#F9FAFB', border: '1px solid var(--border-subtle)', borderRadius: '12px', padding: '14px 22px' }}>
          <span style={{ fontSize: '11px', fontWeight: 600, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
            {split ? 'Your order numbers' : 'Your order number'}
          </span>
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <span style={{ fontSize: '26px', fontWeight: 800 }}>{orderNumbers}</span>
          </div>
        </div>

        {/* Live progress, under the order number: one bar per order, a red notice
            when cancelled. Same component as the track order page. */}
        <div style={{ marginTop: '16px', maxWidth: '360px', marginInline: 'auto', display: 'flex', flexDirection: 'column', gap: '14px', textAlign: 'left' }}>
          {orders.map((o) => {
            const status = liveStatus[o.orderId] ?? o.orderStatus;
            const label = kindLabel(o.kind);
            return (
              <div key={o.orderId}>
                {split && (
                  <div style={{ fontSize: '12px', fontWeight: 700, marginBottom: '8px', textAlign: 'center' }}>
                    Order #{o.orderId}{label ? ` · ${label}` : ''}
                  </div>
                )}
                {isCancelled(status) ? <CancelledNotice /> : <OrderProgress status={status} delivery={delivery} />}
              </div>
            );
          })}
        </div>

        {trackingUrl && (
          <div style={{ marginTop: '16px', maxWidth: '340px', marginInline: 'auto', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '6px' }}>
            {/* Plain text button, not a boxed control, so the link can still be copied. */}
            <button onClick={copyTrackingLink} aria-label="Copy link"
              style={{ padding: 0, border: 'none', background: 'none', color: copyState === 'failed' ? '#B91C1C' : copyState === 'done' ? '#047857' : 'var(--text-primary)', fontSize: '14px', fontWeight: 700, cursor: 'pointer' }}>
              {copyState === 'done' ? 'Copied' : copyState === 'failed' ? "Couldn't copy" : 'Copy link'}
            </button>
            <p style={{ fontSize: '13px', color: 'var(--text-secondary)', margin: 0 }}>
              Save this link to check on your order later.
            </p>
          </div>
        )}
      </div>

      <div style={{ flex: 1, padding: '16px', display: 'flex', flexDirection: 'column', gap: '16px' }}>
        {split && (
          <p style={{ fontSize: '12px', color: '#92400E', margin: 0, background: '#FEF3C7', borderRadius: '8px', padding: '8px 10px' }}>
            Your checkout was placed as 2 separate orders. Ready items and pre-order items are fulfilled at different times.
          </p>
        )}

        {/* Per-order items (one section normally, two when split) */}
        {orders.map((o) => {
          const label = kindLabel(o.kind);
          return (
            <section key={o.orderId} style={{ background: 'white', border: '1px solid var(--border-subtle)', borderRadius: 'var(--card-radius)', boxShadow: 'var(--shadow-card)', padding: '14px' }}>
              {split && (
                <div style={{ marginBottom: '8px' }}>
                  <span style={{ fontSize: '12px', fontWeight: 700, color: 'var(--text-primary)' }}>Order #{o.orderId}{label ? ` · ${label}` : ''}</span>
                </div>
              )}
              {o.items.map((it, i) => (
                <div key={i} style={{ display: 'flex', justifyContent: 'space-between', gap: '10px', fontSize: '13px', marginBottom: '6px' }}>
                  <span style={{ color: 'var(--text-secondary)', minWidth: 0 }}>
                    {it.quantity} × {it.productName}
                    {it.modifiers && it.modifiers.length > 0 && (
                      <span style={{ display: 'block', fontSize: '11px', color: 'var(--text-muted)', marginTop: '1px' }}>
                        {it.modifiers.map((m) => m.optionName).join(', ')}
                      </span>
                    )}
                    {it.notes && (
                      <span style={{ display: 'block', fontSize: '11px', color: 'var(--text-muted)', fontStyle: 'italic', marginTop: '1px' }}>“{it.notes}”</span>
                    )}
                  </span>
                  <span style={{ whiteSpace: 'nowrap' }}>{formatMoney(it.subtotal, currency)}</span>
                </div>
              ))}
              {split && (
                <div style={{ borderTop: '1px solid var(--border-subtle)', marginTop: '6px', paddingTop: '6px', display: 'flex', flexDirection: 'column', gap: '3px' }}>
                  <Row label="Subtotal" value={formatMoney(o.subtotal, currency)} />
                  {o.deliveryFee + o.deliveryDiscount > 0 && <Row label="Delivery fee" value={formatMoney(o.deliveryFee + o.deliveryDiscount, currency)} />}
                  {o.discountAmount > 0 && <Row label={`Discount${result.discountCode ? ` (${result.discountCode})` : ''}`} value={`− ${formatMoney(o.discountAmount, currency)}`} accent="#065F46" />}
                  {o.deliveryDiscount > 0 && <Row label={`${o.freeDelivery ? 'Free delivery' : 'Delivery discount'}${result.discountCode ? ` (${result.discountCode})` : ''}`} value={`− ${formatMoney(o.deliveryDiscount, currency)}`} accent="#065F46" />}
                  <Row label="Order total" value={formatMoney(o.totalAmount, currency)} bold />
                </div>
              )}
            </section>
          );
        })}

        {/* Combined breakdown */}
        <section style={{ background: 'white', border: '1px solid var(--border-subtle)', borderRadius: 'var(--card-radius)', boxShadow: 'var(--shadow-card)', padding: '14px', display: 'flex', flexDirection: 'column', gap: '4px' }}>
          <Row label="Subtotal" value={formatMoney(result.subtotal, currency)} />
          {result.deliveryFeePending
            ? <Row label="Delivery fee" value="To be confirmed" accent="#92400E" />
            : result.deliveryFee + result.deliveryDiscount > 0 && <Row label="Delivery fee" value={formatMoney(result.deliveryFee + result.deliveryDiscount, currency)} />}
          {result.discountAmount > 0 && <Row label={`Discount (${result.discountCode})`} value={`− ${formatMoney(result.discountAmount, currency)}`} accent="#065F46" />}
          {result.deliveryDiscount > 0 && <Row label={`${result.freeDelivery ? 'Free delivery' : 'Delivery discount'} (${result.discountCode})`} value={`− ${formatMoney(result.deliveryDiscount, currency)}`} accent="#065F46" />}
          <div style={{ borderTop: '1px solid var(--border-subtle)', marginTop: '4px', paddingTop: '8px' }}>
            <Row label={result.deliveryFeePending ? 'Estimated total' : split ? 'Combined total' : 'Total'} value={formatMoney(result.totalAmount, currency)} bold />
          </div>
          {result.deliveryFeePending && (
            <p style={{ fontSize: '11px', color: '#92400E', margin: '4px 0 0' }}>
              The delivery fee will be confirmed by the seller over WhatsApp.
            </p>
          )}
        </section>

        {/* Payment */}
        {(result.paymentMethod || result.paymentInstruction) && (
          <section style={{ background: 'white', border: '1px solid var(--border-subtle)', borderRadius: 'var(--card-radius)', boxShadow: 'var(--shadow-card)', padding: '14px' }}>
            <div style={{ fontSize: '12px', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '6px' }}>Payment</div>
            {result.paymentMethod && <div style={{ fontSize: '14px', fontWeight: 600, color: 'var(--text-primary)' }}>{result.paymentMethod}</div>}
            {result.paymentInstruction && (
              <p style={{ fontSize: '13px', color: 'var(--text-secondary)', marginTop: '8px', lineHeight: 1.5, whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>{result.paymentInstruction}</p>
            )}
          </section>
        )}

        {waUrl && (
          <p style={{ fontSize: '12px', color: 'var(--text-secondary)', textAlign: 'center', margin: 0 }}>
            Want to confirm or ask the store something? Message them on WhatsApp.
          </p>
        )}
      </div>

      <div style={{ position: 'sticky', bottom: 0, padding: '16px', background: 'white', borderTop: '1px solid var(--border-subtle)', display: 'flex', flexDirection: 'column', gap: '10px' }}>
        {waUrl && (
          <a href={waUrl} target="_blank" rel="noopener noreferrer"
            style={{ height: '48px', borderRadius: '12px', border: '1.5px solid #25D366', background: 'white', color: '#075E54', fontSize: '15px', fontWeight: 700, textDecoration: 'none', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px' }}>
            <WhatsAppIcon size={18} color="#075E54" /> Message on WhatsApp
          </a>
        )}
        <button onClick={onBackToShop}
          style={{ height: '44px', borderRadius: '12px', border: `1px solid ${accent}`, background: 'white', color: accent, fontSize: '14px', fontWeight: 600, cursor: 'pointer' }}>
          Back to shop
        </button>
      </div>
    </div>
  );
}

function Row({ label, value, bold, accent }: { label: string; value: string; bold?: boolean; accent?: string }) {
  return (
    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: bold ? '15px' : '13px' }}>
      <span style={{ color: accent || 'var(--text-secondary)', fontWeight: bold ? 700 : 400 }}>{label}</span>
      <span style={{ color: accent || 'var(--text-primary)', fontWeight: bold ? 700 : 500 }}>{value}</span>
    </div>
  );
}
