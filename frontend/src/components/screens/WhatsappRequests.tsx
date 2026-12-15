import { useCallback, useEffect, useState } from 'react';
import { MessageCircle } from 'lucide-react';
import { whatsappRequestsApi, type WhatsappRequestResult } from '../../lib/api';
import { waLink } from '../../lib/whatsapp';
import { setPendingConvert } from '../../lib/whatsappConvert';
import { formatMoney } from '../../lib/currency';
import { formatDateTime } from '../../lib/adminDatetime';
import { Button } from '../Button';
import type { Store } from '../../App';

/**
 * The seller's WhatsApp requests inbox, shown at the top of Orders. Each NEW request is
 * a lead (never an order): the seller opens the chat, makes an order from it (which
 * pre-fills the Add-order screen and converts on save), or dismisses it. Requests never
 * count in orders, sales, analytics, customers or stock until converted.
 */
export function WhatsappRequests({ store, onNavigate }: { store: Store; onNavigate: (screen: string) => void }) {
  const storeId = Number(store.id);
  const [requests, setRequests] = useState<WhatsappRequestResult[]>([]);
  const [loaded, setLoaded] = useState(false);

  const load = useCallback(() => {
    whatsappRequestsApi.list(storeId)
      .then(setRequests)
      .catch(() => setRequests([]))
      .finally(() => setLoaded(true));
  }, [storeId]);

  useEffect(() => { load(); }, [load]);

  const openChat = (r: WhatsappRequestResult) => {
    const url = waLink(r.customerPhone, `Hi ${r.customerName}, about your order ${r.refCode}:`);
    if (url) window.open(url, '_blank');
  };

  const makeOrder = (r: WhatsappRequestResult) => {
    setPendingConvert({
      requestId: r.id, storeId, refCode: r.refCode, originalSnapshot: r.itemsSnapshot,
      customerName: r.customerName, phone: r.customerPhone,
      orderType: r.orderType === 'DELIVERY' ? 'DELIVERY' : 'PICKUP',
      deliveryAddress: r.address ?? undefined, notes: r.notes ?? undefined, items: r.items,
    });
    onNavigate('orders-add');
  };

  const dismiss = async (r: WhatsappRequestResult) => {
    try { await whatsappRequestsApi.dismiss(storeId, r.id); } catch { /* reload reflects reality */ }
    load();
  };

  // Nothing to show until there is at least one request (keeps Orders uncluttered).
  if (!loaded || requests.length === 0) return null;

  return (
    <section style={{ background: 'var(--bg-card)', border: '1px solid var(--border-subtle)', borderRadius: 'var(--card-radius)', padding: '20px', marginBottom: '20px' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '14px' }}>
        <MessageCircle size={18} style={{ color: '#25D366' }} />
        <h3 style={{ margin: 0 }}>WhatsApp requests</h3>
        <span style={{ background: '#25D366', color: 'white', fontSize: '12px', fontWeight: 700, borderRadius: '999px', padding: '2px 9px' }}>{requests.length}</span>
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
        {requests.map((r) => (
          <div key={r.id} style={{ border: '1px solid var(--border-subtle)', borderRadius: 'var(--card-radius)', padding: '12px 14px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', gap: '12px', flexWrap: 'wrap' }}>
              <div style={{ minWidth: 0 }}>
                <div style={{ fontWeight: 600, fontSize: '14px' }}>{r.customerName} · {r.customerPhone}</div>
                <div className="text-xs" style={{ color: 'var(--text-muted)' }}>{formatDateTime(r.createdAt)} · Ref {r.refCode}</div>
              </div>
              <div style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                <div style={{ fontWeight: 700, fontSize: '14px' }}>{formatMoney(r.total, r.currency)}</div>
                <div className="text-xs" style={{ color: 'var(--text-muted)' }}>
                  {r.orderType === 'DELIVERY' ? 'Delivery' : 'Pickup'}
                </div>
              </div>
            </div>
            <div className="text-small" style={{ color: 'var(--text-secondary)', marginTop: '8px', whiteSpace: 'pre-wrap' }}>{r.itemsSnapshot}</div>
            {r.orderType === 'DELIVERY' && r.address && (
              <div className="text-xs" style={{ color: 'var(--text-muted)', marginTop: '4px' }}>To: {r.address}</div>
            )}
            {r.notes && <div className="text-xs" style={{ color: 'var(--text-muted)', marginTop: '4px', fontStyle: 'italic' }}>Note: {r.notes}</div>}
            <div style={{ display: 'flex', gap: '8px', marginTop: '12px', flexWrap: 'wrap' }}>
              <Button variant="secondary" onClick={() => openChat(r)}>Open chat</Button>
              <Button variant="primary" onClick={() => makeOrder(r)}>Make order</Button>
              <Button variant="secondary" onClick={() => dismiss(r)}>Dismiss</Button>
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}
