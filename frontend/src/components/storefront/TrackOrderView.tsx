import { useCallback, useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { storefrontApi, ApiError, type TrackingResult } from '../../lib/api';
import { formatMoney } from '../../lib/currency';
import { waLink } from '../../lib/whatsapp';
import { WhatsAppIcon } from '../icons/WhatsAppIcon';
import { SkeletonBlock, useSkeletonDelay } from '../Skeleton';
import { OrderProgress, CancelledNotice } from './OrderProgress';

function kindLabel(kind: string): string | null {
  return kind === 'READY' ? 'Ready now' : kind === 'PREORDER' ? 'Pre-order' : null;
}

/** Adds a <meta name> to <head> for the lifetime of the component, then removes it. */
function useHeadMeta(name: string, content: string) {
  useEffect(() => {
    const el = document.createElement('meta');
    el.setAttribute('name', name);
    el.setAttribute('content', content);
    document.head.appendChild(el);
    return () => { document.head.removeChild(el); };
  }, [name, content]);
}

/**
 * Public order-status page reached by a private tracking link (/track/:token).
 * noindex keeps the link out of search engines; no-referrer stops the token
 * leaking to other sites via the Referer header. The token is never logged.
 * Status refreshes every 60 seconds; a failed refresh keeps the last good view.
 */
export function TrackOrderView() {
  const { token } = useParams<{ token: string }>();
  const [data, setData] = useState<TrackingResult | null>(null);
  const [state, setState] = useState<'loading' | 'ok' | 'notfound' | 'error'>('loading');

  useHeadMeta('robots', 'noindex, nofollow');
  useHeadMeta('referrer', 'no-referrer');

  const load = useCallback(async (initial: boolean) => {
    if (!token) { setState('notfound'); return; }
    if (initial) setState('loading');
    try {
      const res = await storefrontApi.trackOrder(token);
      setData(res);
      setState('ok');
    } catch (e) {
      // Never log the token (or the error, which could echo the URL).
      if (e instanceof ApiError && e.status === 404) setState('notfound');
      else if (initial) setState('error');
      // A background-refresh failure keeps the last good data on screen.
    }
  }, [token]);

  useEffect(() => { load(true); }, [load]);
  useEffect(() => {
    const id = window.setInterval(() => load(false), 60_000);
    return () => window.clearInterval(id);
  }, [load]);

  const wrap = (children: React.ReactNode) => (
    <div style={{ minHeight: '100%', background: 'var(--bg-app)', padding: '24px 16px' }}>
      <div style={{ maxWidth: 520, margin: '0 auto' }}>{children}</div>
    </div>
  );

  const card = (children: React.ReactNode, extra?: React.CSSProperties) => (
    <section style={{ background: 'white', border: '1px solid var(--border-subtle)', borderRadius: 'var(--card-radius)', boxShadow: 'var(--shadow-card)', padding: 14, marginBottom: 12, ...extra }}>
      {children}
    </section>
  );

  const showSkeleton = useSkeletonDelay(state === 'loading');

  if (state === 'loading') {
    // After the 300ms delay: a header block, a progress bar block and a card block.
    return wrap(
      showSkeleton ? (
        <>
          <SkeletonBlock width="55%" height={16} style={{ margin: '0 auto 16px' }} />
          {card(
            <>
              <SkeletonBlock width="40%" height={14} style={{ marginBottom: 14 }} />
              <SkeletonBlock width="100%" height={40} />
            </>,
          )}
          {card(
            <>
              <SkeletonBlock width="100%" height={14} style={{ marginBottom: 8 }} />
              <SkeletonBlock width="80%" height={14} style={{ marginBottom: 8 }} />
              <SkeletonBlock width="60%" height={14} />
            </>,
          )}
        </>
      ) : null,
    );
  }
  if (state === 'notfound') {
    return wrap(
      <div style={{ background: 'white', border: '1px solid var(--border-subtle)', borderRadius: 'var(--card-radius)', boxShadow: 'var(--shadow-card)', padding: 24, textAlign: 'center' }}>
        <h1 style={{ fontSize: 18, fontWeight: 700, margin: '0 0 8px' }}>Order not found</h1>
        <p className="text-small" style={{ color: 'var(--text-secondary)', margin: 0 }}>
          This tracking link is not valid. You can still find your order with your order number and phone number using Find my order.
        </p>
      </div>,
    );
  }
  if (state === 'error' || !data) {
    return wrap(
      <p className="text-small" style={{ color: 'var(--text-secondary)' }}>
        We could not load your order right now. Please try again in a moment.
      </p>,
    );
  }

  const money = (n: number) => formatMoney(n, data.currency);
  const delivery = data.orderType === 'DELIVERY';
  const fulfilment = delivery ? 'Delivery' : 'Pickup';

  return wrap(
    <>
      <p style={{ textAlign: 'center', fontSize: 13, color: 'var(--text-secondary)', margin: '0 0 16px' }}>
        {data.storeName} · {fulfilment}
      </p>

      {/* One card per order: its number and kind, then the progress bar (or a
          cancelled notice), then the order's items unchanged. */}
      {data.orders.map((o) => {
        const label = kindLabel(o.kind);
        const cancelled = o.status === 'CANCELLED';
        return card(
          <div key={o.orderNumber}>
            <div style={{ fontSize: 13, fontWeight: 700, marginBottom: 12 }}>
              Order #{o.orderNumber}{label ? ` · ${label}` : ''}
            </div>
            {cancelled ? <CancelledNotice /> : <OrderProgress status={o.status} delivery={delivery} />}
            <div style={{ marginTop: 12 }}>
              {o.items.map((it, i) => (
                <div key={i} style={{ padding: '6px 0', borderTop: '1px solid var(--border-subtle)' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10 }}>
                    <span className="text-small">{it.quantity} x {it.name}</span>
                    <span className="text-small" style={{ color: 'var(--text-secondary)', flexShrink: 0 }}>{money(it.lineSubtotal)}</span>
                  </div>
                  {it.modifiers.length > 0 && (
                    <div className="text-xs" style={{ color: 'var(--text-muted)' }}>
                      {it.modifiers.map((m) => m.optionName).join(', ')}
                    </div>
                  )}
                  {it.notes && <div className="text-xs" style={{ color: 'var(--text-muted)' }}>Note: {it.notes}</div>}
                </div>
              ))}
            </div>
          </div>,
        );
      })}

      <p style={{ textAlign: 'center', fontSize: 12, color: 'var(--text-secondary)', margin: '0 0 12px' }}>
        This page updates by itself.
      </p>

      {card(
        <>
          <Row label="Fulfilment" value={fulfilment} />
          <Row label="Subtotal" value={money(data.subtotal)} />
          {data.deliveryFeePending
            ? <Row label="Delivery fee" value="To be confirmed" />
            : data.deliveryFee > 0 && <Row label="Delivery fee" value={money(data.deliveryFee)} />}
          {data.discount > 0 && <Row label="Discount" value={`- ${money(data.discount)}`} />}
          <Row label="Total" value={money(data.total)} strong />
          {data.notes && <Row label="Notes" value={data.notes} />}
        </>,
      )}

      {data.storePhone && data.orderNumbers.length > 0 && (
        <a
          href={waLink(data.storePhone, `Hi ${data.storeName}, I'm checking on order #${data.orderNumbers[0]}.`)}
          target="_blank"
          rel="noopener noreferrer"
          style={{ width: '100%', height: 48, borderRadius: 12, border: '1.5px solid #25D366', background: 'white', color: '#075E54', fontSize: 15, fontWeight: 700, textDecoration: 'none', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8 }}
        >
          <WhatsAppIcon size={18} color="#075E54" /> Contact {data.storeName} on WhatsApp
        </a>
      )}
    </>,
  );
}

function Row({ label, value, strong }: { label: string; value: React.ReactNode; strong?: boolean }) {
  return (
    <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, padding: '5px 0', borderTop: '1px solid var(--border-subtle)' }}>
      <span className="text-xs" style={{ color: 'var(--text-secondary)' }}>{label}</span>
      <span className="text-small" style={{ fontWeight: strong ? 700 : 400, textAlign: 'right', wordBreak: 'break-word' }}>{value}</span>
    </div>
  );
}
