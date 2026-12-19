import { useState } from 'react';
import { ArrowLeft, Search } from 'lucide-react';
import { storefrontApi, type PublicStoreResponse, type GuestCheckoutResult } from '../../lib/api';
import { waLink } from '../../lib/whatsapp';
import { OrderConfirmationView } from './OrderConfirmationView';

interface OrderLookupViewProps {
  store: PublicStoreResponse;
  onBack: () => void;
  onBackToShop: () => void;
}

const BRAND = 'var(--primary-solid)';

/**
 * "Check your order" - a customer who navigated away re-opens their order (and
 * the WhatsApp hand-off) with their order number + phone. On success this renders
 * the shared OrderConfirmationView, so a split order looks identical to the
 * post-checkout screen.
 */
export function OrderLookupView({ store, onBack, onBackToShop }: OrderLookupViewProps) {
  const [orderNumber, setOrderNumber] = useState('');
  const [phone, setPhone] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notFound, setNotFound] = useState(false);
  const [result, setResult] = useState<GuestCheckoutResult | null>(null);

  const submit = async () => {
    setError(null);
    setNotFound(false);
    const id = Number(orderNumber.replace(/\D/g, ''));
    if (!id) { setError('Please enter your order number.'); return; }
    if (phone.replace(/\D/g, '').length < 7) { setError('Please enter the phone number you ordered with.'); return; }

    setLoading(true);
    try {
      setResult(await storefrontApi.lookupOrder(store.slug, { orderId: id, phone: phone.trim() }));
    } catch {
      // One identical message for every failure (wrong number, wrong phone, no
      // match, or a server error). Never reveal which detail was wrong.
      setNotFound(true);
    } finally {
      setLoading(false);
    }
  };

  if (result) return <OrderConfirmationView result={result} store={store} onBackToShop={onBackToShop} heading="Your order" />;

  const inputStyle = { width: '100%', height: '44px', padding: '0 12px', border: '1px solid var(--border-subtle)', borderRadius: 'var(--radius-field)', background: 'white', fontSize: '14px', outline: 'none' } as const;
  const labelStyle = { fontSize: '12px', fontWeight: 600, color: 'var(--text-secondary)', display: 'block', marginBottom: '6px' } as const;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', minHeight: '100%', background: 'var(--bg-app)' }}>
      <div style={{ position: 'sticky', top: 0, zIndex: 20, padding: '12px 16px', background: 'white', borderBottom: '1px solid var(--border-subtle)', display: 'flex', alignItems: 'center', gap: '10px' }}>
        <button onClick={onBack} aria-label="Back" style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--text-secondary)', display: 'flex' }}><ArrowLeft size={20} /></button>
        <h1 style={{ fontSize: '16px', fontWeight: 700, margin: 0 }}>Check your order</h1>
      </div>

      <div style={{ flex: 1, padding: '16px', display: 'flex', flexDirection: 'column', gap: '14px' }}>
        <p style={{ fontSize: '13px', color: 'var(--text-secondary)', margin: 0 }}>
          Enter your order number and the phone number you ordered with.
        </p>

        {notFound && (
          <div style={{ background: 'white', border: '1px solid var(--border-subtle)', borderRadius: 'var(--card-radius)', boxShadow: 'var(--shadow-card)', padding: '16px' }}>
            <h2 style={{ fontSize: '15px', fontWeight: 700, margin: '0 0 6px' }}>Hmm, we can't find that order</h2>
            <p style={{ fontSize: '13px', color: 'var(--text-secondary)', margin: '0 0 12px', lineHeight: 1.5 }}>
              Please check your order number and phone number and try again.
              {store.phoneNumber && (
                <>
                  {' '}Still stuck?{' '}
                  <a href={waLink(store.phoneNumber, `Hi ${store.name}, I need help finding my order.`)}
                    target="_blank" rel="noopener noreferrer"
                    style={{ color: 'var(--primary-solid)', fontWeight: 600, textDecoration: 'underline' }}>
                    Message the store on WhatsApp
                  </a>.
                </>
              )}
            </p>
            <button onClick={onBackToShop}
              style={{ height: '40px', padding: '0 16px', borderRadius: 'var(--radius-field)', border: '1px solid var(--border-subtle)', background: 'white', cursor: 'pointer', fontSize: '14px', fontWeight: 600, color: 'var(--text-primary)' }}>
              Back to shop
            </button>
          </div>
        )}
        <div>
          <label style={labelStyle}>Order number</label>
          <input style={inputStyle} inputMode="numeric" value={orderNumber}
            onChange={(e) => setOrderNumber(e.target.value.replace(/[^\d]/g, ''))}
            placeholder="e.g. 42" onKeyDown={(e) => { if (e.key === 'Enter') submit(); }} />
        </div>
        <div>
          <label style={labelStyle}>Phone number</label>
          <input style={inputStyle} type="tel" inputMode="tel" value={phone}
            onChange={(e) => setPhone(e.target.value.replace(/[^\d+\-\s]/g, ''))}
            placeholder="8123 4567" onKeyDown={(e) => { if (e.key === 'Enter') submit(); }} />
        </div>
        {error && <p style={{ fontSize: '13px', color: '#B91C1C', margin: 0 }}>{error}</p>}
      </div>

      <div style={{ position: 'sticky', bottom: 0, padding: '16px', background: 'white', borderTop: '1px solid var(--border-subtle)' }}>
        <button onClick={submit} disabled={loading}
          style={{ width: '100%', height: '48px', borderRadius: '12px', border: 'none', cursor: loading ? 'not-allowed' : 'pointer', background: BRAND, color: 'white', fontSize: '15px', fontWeight: 700, opacity: loading ? 0.7 : 1, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px' }}>
          <Search size={17} /> {loading ? 'Checking…' : 'Check order'}
        </button>
      </div>
    </div>
  );
}
