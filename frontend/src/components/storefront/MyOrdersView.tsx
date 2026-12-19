import { useEffect, useState } from 'react';
import { ArrowLeft } from 'lucide-react';
import { storefrontApi } from '../../lib/api';
import type { SavedOrder } from '../../lib/lastOrder';
import { OrderStageDots, stageName, isFinished } from './OrderProgress';

interface MyOrdersViewProps {
  orders: SavedOrder[];
  onBack: () => void;
  /** Open one order's tracking page (same tab). */
  onOpenOrder: (token: string) => void;
  /** Open the check your order form. */
  onCheckAnother: () => void;
  /** Called once when a loaded order is seen finished, to record finishedAt. */
  onFinished?: (token: string) => void;
}

/** Status loaded from the tracking endpoint for one saved order. */
interface Loaded {
  delivery: boolean;
  status: string;
  items: number;
}

/** Today, Yesterday, or a short date like "17 Dec" from a saved timestamp. */
function savedDateLabel(ts: number, now: number = Date.now()): string {
  const d = new Date(ts);
  const n = new Date(now);
  const sameDay = (a: Date, b: Date) => a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
  if (sameDay(d, n)) return 'Today';
  const yesterday = new Date(n);
  yesterday.setDate(n.getDate() - 1);
  if (sameDay(d, yesterday)) return 'Yesterday';
  return `${d.getDate()} ${d.toLocaleString('en', { month: 'short' })}`;
}

/**
 * The "My orders" screen: every recent checkout remembered for this store. Cards
 * render at once from the saved data (number + date), then fill in the stage,
 * dots and the type/items line from the tracking endpoint per order in parallel.
 * A failed or not-found status leaves that card with its number and date only.
 */
export function MyOrdersView({ orders, onBack, onOpenOrder, onCheckAnother, onFinished }: MyOrdersViewProps) {
  const [info, setInfo] = useState<Record<string, Loaded>>({});

  useEffect(() => {
    let cancelled = false;
    orders.forEach((o) => {
      storefrontApi.trackOrder(o.token)
        .then((res) => {
          if (cancelled) return;
          const first = res.orders[0];
          const items = res.orders.reduce((sum, ord) => sum + ord.items.reduce((n, it) => n + it.quantity, 0), 0);
          // A split checkout is finished only when every order in it is finished.
          const finished = res.orders.length > 0 && res.orders.every((ord) => isFinished(ord.status));
          if (finished && o.finishedAt == null) onFinished?.(o.token);
          setInfo((prev) => ({
            ...prev,
            [o.token]: { delivery: res.orderType === 'DELIVERY', status: first?.status ?? 'PENDING', items },
          }));
        })
        .catch(() => { /* keep the card with its number and date only */ });
    });
    return () => { cancelled = true; };
  }, [orders, onFinished]);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', minHeight: '100%', background: 'var(--bg-app)' }}>
      <div style={{ position: 'sticky', top: 0, zIndex: 20, padding: '12px 16px', background: 'white', borderBottom: '1px solid var(--border-subtle)', display: 'flex', alignItems: 'center', gap: '10px' }}>
        <button onClick={onBack} aria-label="Back" style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--text-secondary)', display: 'flex' }}><ArrowLeft size={20} /></button>
        <h1 style={{ fontSize: '16px', fontWeight: 700, margin: 0 }}>My orders</h1>
      </div>

      <div style={{ flex: 1, padding: '16px', display: 'flex', flexDirection: 'column', gap: '10px' }}>
        {orders.map((o) => {
          const loaded = info[o.token];
          const plural = o.orderNumbers.length > 1;
          const title = `Order${plural ? 's' : ''} ${o.orderNumbers.map((n) => `#${n}`).join(', ')}`;
          const cancelled = loaded ? loaded.status === 'CANCELLED' : false;
          const stage = loaded ? stageName(loaded.status, loaded.delivery) : '';
          const typeWord = loaded ? (loaded.delivery ? 'Delivery' : 'Pickup') : '';
          const dateWord = savedDateLabel(o.savedAt);
          const line2 = loaded
            ? `${typeWord} · ${loaded.items} item${loaded.items === 1 ? '' : 's'} · ${dateWord}`
            : dateWord;
          return (
            <button
              key={o.token}
              type="button"
              onClick={() => onOpenOrder(o.token)}
              style={{ textAlign: 'left', width: '100%', background: 'white', border: '1px solid var(--border-subtle)', borderRadius: '12px', padding: '16px', cursor: 'pointer', display: 'flex', flexDirection: 'column', gap: '8px' }}
            >
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '10px' }}>
                <span style={{ fontSize: '14px', fontWeight: 700, color: 'var(--text-primary)' }}>{title}</span>
                {stage && (
                  <span style={{ fontSize: '12px', fontWeight: 700, color: cancelled ? '#B91C1C' : 'var(--text-primary)', flexShrink: 0 }}>{stage}</span>
                )}
              </div>
              <div style={{ fontSize: '12px', color: 'var(--text-secondary)' }}>{line2}</div>
              {loaded && !cancelled && <OrderStageDots status={loaded.status} delivery={loaded.delivery} />}
            </button>
          );
        })}

        <button
          type="button"
          onClick={onCheckAnother}
          style={{ marginTop: '6px', width: '100%', height: '44px', borderRadius: '8px', border: '1px solid #D9D9D9', background: 'white', color: 'var(--text-primary)', fontSize: '14px', fontWeight: 700, cursor: 'pointer' }}
        >
          Check another order
        </button>
      </div>
    </div>
  );
}
