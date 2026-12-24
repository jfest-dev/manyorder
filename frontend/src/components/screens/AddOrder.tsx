import { useEffect, useMemo, useRef, useState } from 'react';
import { Trash2 } from 'lucide-react';
import { Button } from '../Button';
import { FieldInput, FieldSelect } from '../Field';
import { OrderTypeToggle } from '../OrderTypeToggle';
import { AutoTextarea } from '../AutoTextarea';
import {
  ManualLineComposer,
  type ComposedLine,
  type ComposerPending,
  type ManualLineComposerHandle,
} from '../ManualLineComposer';
import { ordersApi, productsApi, whatsappRequestsApi, ProductResponse, PaymentStatus, OrderType } from '../../lib/api';
import { formatMoney } from '../../lib/currency';
import { paymentOptionsForCurrency } from '../../lib/paymentOptions';
import { lineSignature } from '../../lib/cart';
import { resolveSelectedOptions, type ResolvedOption } from '../../lib/modifiers';
import { takePendingConvert } from '../../lib/whatsappConvert';
import { useAlert, useConfirm } from '../ConfirmDialog';
import type { Store } from '../../App';

interface AddOrderProps {
  store: Store;
  onNavigate: (screen: string) => void;
}

interface Line {
  key: string; // signature: product + chosen options + note
  product: ProductResponse;
  quantity: number;
  modifierOptionIds: number[];
  notes?: string;
  selectedOptions: ResolvedOption[];
  unitPrice: number;
}

const sectionCard: React.CSSProperties = {
  background: 'var(--bg-card)',
  borderRadius: 'var(--card-radius)',
  border: '1px solid var(--border-subtle)',
  padding: '24px',
};

const textareaStyle: React.CSSProperties = {
  width: '100%', minHeight: '88px', padding: '10px 14px', resize: 'vertical',
  borderRadius: 'var(--radius-field)', border: '1px solid var(--border-strong)',
  background: 'var(--bg-card)', fontSize: '14px', lineHeight: 1.5, fontFamily: 'inherit', outline: 'none',
};

export function AddOrder({ store, onNavigate }: AddOrderProps) {
  const storeId = Number(store.id);
  const notify = useAlert();
  const confirm = useConfirm();
  const composerRef = useRef<ManualLineComposerHandle>(null);
  const [pending, setPending] = useState<ComposerPending | null>(null);

  // "Make order" handoff: taken once on mount. When present, this screen pre-fills from
  // the request and its save converts the request into an order instead of creating one.
  const [prefill] = useState(() => {
    const p = takePendingConvert();
    return p && p.storeId === storeId ? p : null;
  });

  const [products, setProducts] = useState<ProductResponse[]>([]);
  const [customerName, setCustomerName] = useState(prefill?.customerName ?? '');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState(prefill?.phone ?? '');
  const [orderType, setOrderType] = useState<OrderType>(prefill?.orderType ?? 'PICKUP');
  const [deliveryAddress, setDeliveryAddress] = useState(prefill?.deliveryAddress ?? '');
  const [lines, setLines] = useState<Line[]>([]);
  const [paymentMethod, setPaymentMethod] = useState('Cash');
  const [paymentReference, setPaymentReference] = useState('');
  const [paymentStatus, setPaymentStatus] = useState<PaymentStatus>('UNPAID');
  const [notes, setNotes] = useState(prefill?.notes ?? '');
  const [busy, setBusy] = useState(false);
  // Manual-order payment labels follow the store currency's full set (not limited
  // by the storefront switches), plus a free-form Other.
  const paymentMethodOptions = useMemo(() => [
    ...paymentOptionsForCurrency(store.currency).map((o) => ({ value: o, label: o })),
    { value: 'Other', label: 'Other' },
  ], [store.currency]);

  useEffect(() => {
    productsApi
      .list(storeId, true)
      .then(setProducts)
      .catch((e) => { void notify({ message: e?.message || 'Could not load products' }); });
  }, [storeId]);

  // Once products are loaded, build the lines for a "Make order" prefill. Items whose
  // product is no longer in the list are skipped (the seller sees the original text and
  // can add them); current prices apply, since lines are built from the live product.
  useEffect(() => {
    if (!prefill || products.length === 0) return;
    for (const it of prefill.items) {
      const product = products.find((p) => p.id === it.productId);
      if (product) {
        addComposedLine({ product, quantity: it.quantity, modifierOptionIds: it.modifierOptionIds ?? [], notes: undefined });
      }
    }
    // Run once after products arrive.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [products]);

  const total = useMemo(
    () => lines.reduce((sum, l) => sum + l.unitPrice * l.quantity, 0),
    [lines],
  );

  // Same product with different modifiers / note is a separate line (by signature).
  const mergeLine = (prev: Line[], c: ComposedLine): Line[] => {
    const key = lineSignature({ productId: c.product.id, modifierOptionIds: c.modifierOptionIds, notes: c.notes });
    const { selectedOptions, modifiersTotal } = resolveSelectedOptions(c.product, c.modifierOptionIds);
    const unitPrice = c.product.price + modifiersTotal;
    const existing = prev.find((l) => l.key === key);
    if (existing) return prev.map((l) => (l.key === key ? { ...l, quantity: l.quantity + c.quantity } : l));
    return [...prev, { key, product: c.product, quantity: c.quantity, modifierOptionIds: c.modifierOptionIds, notes: c.notes, selectedOptions, unitPrice }];
  };

  const addComposedLine = (c: ComposedLine) => setLines((prev) => mergeLine(prev, c));

  const submit = async () => {
    if (!customerName.trim()) {
      await notify({ message: 'Customer name is required' });
      return;
    }
    // Delivery needs a way to reach the customer; pickup/walk-in does not.
    if (orderType === 'DELIVERY' && !phone.trim()) {
      await notify({ message: 'A phone number is required for delivery orders.' });
      return;
    }

    // A product picked in the composer but never added must not be lost silently.
    let finalLines = lines;
    if (pending) {
      if (pending.addable) {
        const addIt = await confirm({
          title: 'Unsaved item',
          message: `You picked ${pending.productName} but haven't added it. Add it now?`,
          confirmLabel: 'Add and save',
          cancelLabel: 'Go back',
        });
        if (!addIt) return;
        const committed = composerRef.current?.commitPending() ?? null;
        if (committed) {
          finalLines = mergeLine(lines, committed);
          setLines(finalLines);
        }
      } else {
        // A required option is still unchosen, so the item can't be added yet.
        await notify({ message: `Choose the required options for ${pending.productName} before it can be added.` });
        return;
      }
    }

    if (finalLines.length === 0) {
      await notify({ message: 'Add at least one item to the order.' });
      return;
    }

    setBusy(true);
    const payload = {
      customerName: customerName.trim(),
      email: email.trim() || undefined,
      phoneNumber: phone.trim() || undefined,
      orderType,
      deliveryAddress:
        orderType === 'DELIVERY' && deliveryAddress.trim() ? deliveryAddress.trim() : undefined,
      items: finalLines.map((l) => ({
        productId: l.product.id,
        quantity: l.quantity,
        modifierOptionIds: l.modifierOptionIds.length ? l.modifierOptionIds : undefined,
        notes: l.notes,
      })),
      paymentStatus,
      paymentMethod: paymentMethod || undefined,
      paymentReference: paymentReference.trim() || undefined,
      notes: notes.trim() || undefined,
    };
    try {
      // Converting a request runs the same manual-order checks (stock, etc.); the server
      // adds the provenance note and marks the request CONVERTED. A failed check throws a
      // plain reason and leaves the request untouched, so the seller can retry.
      const order = prefill
        ? await whatsappRequestsApi.convert(storeId, prefill.requestId, payload)
        : await ordersApi.create(storeId, payload);
      const who = customerName.trim();
      await notify({
        title: 'Order created',
        message: prefill
          ? `Request ${prefill.refCode} is now order #${order.id} for ${who}.`
          : `Order #${order.id} is created for ${who}.`,
        buttonLabel: 'View order',
      });
      onNavigate('orders-all');
    } catch (e: any) {
      await notify({ message: e?.message || 'Could not create order' });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div>
      <div style={{ marginBottom: '24px' }}>
        <h1 style={{ marginBottom: '8px' }}>{prefill ? 'Make order from request' : 'Add New Order'}</h1>
        <p className="text-small" style={{ color: 'var(--text-secondary)' }}>
          {prefill ? 'Everything below is editable. Saving creates a normal order and runs the usual checks.' : 'Create a new order manually'}
        </p>
        {prefill && (
          <div style={{ marginTop: '12px', background: '#ECFDF5', border: '1px solid #A7F3D0', borderRadius: '8px', padding: '10px 12px' }}>
            <p className="text-xs" style={{ margin: 0, color: '#065F46', lineHeight: 1.5 }}>
              <strong>Request {prefill.refCode}.</strong> The customer first asked for: {prefill.originalSnapshot.replace(/\n/g, '; ')}. Prices are current, so the total may differ.
            </p>
          </div>
        )}
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: '1.6fr 1fr', gap: '24px', alignItems: 'start' }}>
        {/* Left column */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '24px' }}>
          <div style={sectionCard}>
            <h3 style={{ marginBottom: '20px' }}>Customer Information</h3>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
              <FieldInput label="Customer Name" placeholder="Enter customer name" value={customerName} onChange={setCustomerName} required />
              <FieldInput label="Email Address" type="email" placeholder="customer@example.com" value={email} onChange={setEmail} />
              <FieldInput
                label="Phone Number"
                type="tel"
                inputMode="tel"
                placeholder="+65 8123 4567"
                value={phone}
                onChange={setPhone}
                required={orderType === 'DELIVERY'}
                helperText={orderType === 'DELIVERY' ? 'Required for delivery orders.' : 'Optional for pickup orders.'}
              />
              <OrderTypeToggle value={orderType} onChange={setOrderType} />
              {orderType === 'DELIVERY' && (
                <div>
                  <p className="text-small" style={{ fontWeight: 500, marginBottom: '6px' }}>Delivery Address</p>
                  <AutoTextarea
                    value={deliveryAddress}
                    onChange={setDeliveryAddress}
                    maxLength={255}
                    ariaLabel="Delivery Address"
                    placeholder="Address can be added later if you don't have it yet"
                    helperText="Optional. You can fill this in later via Edit Order."
                  />
                </div>
              )}
            </div>
          </div>

          <div style={sectionCard}>
            <h3 style={{ marginBottom: '20px' }}>Order Items</h3>
            <ManualLineComposer ref={composerRef} products={products} currency={store.currency} onAdd={addComposedLine} onPendingChange={setPending} />

            {lines.length === 0 ? (
              <div
                className="text-small"
                style={{
                  border: '1px dashed var(--border-strong)', borderRadius: 'var(--radius-medium)',
                  padding: '28px', textAlign: 'center', color: 'var(--text-muted)',
                }}
              >
                No products added yet
              </div>
            ) : (
              <div>
                {lines.map((l) => (
                  <div
                    key={l.key}
                    className="text-small"
                    style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '10px', padding: '10px 0', borderBottom: '1px solid var(--border-subtle)' }}
                  >
                    <span style={{ flex: 1, minWidth: 0 }}>
                      {l.product.name}
                      {l.selectedOptions.length > 0 && (
                        <span style={{ display: 'block', color: 'var(--text-muted)', fontSize: '12px' }}>
                          {l.selectedOptions.map((o) => o.optionName).join(', ')}
                        </span>
                      )}
                      {l.notes && <span style={{ display: 'block', color: 'var(--text-muted)', fontSize: '12px', fontStyle: 'italic' }}>“{l.notes}”</span>}
                    </span>
                    <span style={{ width: '60px', textAlign: 'right' }}>× {l.quantity}</span>
                    <span style={{ width: '100px', textAlign: 'right', fontWeight: 600 }}>
                      {formatMoney(l.unitPrice * l.quantity, store.currency)}
                    </span>
                    <button
                      onClick={() => setLines((prev) => prev.filter((x) => x.key !== l.key))}
                      style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--error-color)', padding: '4px' }}
                    >
                      <Trash2 size={15} />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Right column */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '24px' }}>
          <div style={sectionCard}>
            <h3 style={{ marginBottom: '20px' }}>Order Details</h3>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
              <FieldSelect
                label="Payment Method"
                options={paymentMethodOptions}
                value={paymentMethod}
                onChange={setPaymentMethod}
              />
              <FieldInput
                label="Payment Reference (Optional)"
                placeholder="e.g., TXN123456 or Account Number"
                value={paymentReference}
                onChange={setPaymentReference}
                helperText="Transaction ID, account number, or reference number"
              />
              <FieldSelect
                label="Payment Status"
                options={[
                  { value: 'UNPAID', label: 'Unpaid' },
                  { value: 'PAID', label: 'Paid' },
                ]}
                value={paymentStatus}
                onChange={(v) => setPaymentStatus(v as PaymentStatus)}
              />
              <div>
                <p className="text-small" style={{ fontWeight: 500, marginBottom: '6px' }}>Order Status</p>
                <p className="text-small" style={{ color: 'var(--text-secondary)' }}>
                  New orders start as <strong>Pending</strong>. Move them forward from the Orders page.
                </p>
              </div>
              <div>
                <p className="text-small" style={{ fontWeight: 500, marginBottom: '6px' }}>Notes</p>
                <AutoTextarea
                  value={notes}
                  onChange={setNotes}
                  maxLength={255}
                  ariaLabel="Notes"
                  placeholder="Anything to remember about this order"
                />
              </div>
            </div>
          </div>

          <div style={sectionCard}>
            <h3 style={{ marginBottom: '20px' }}>Order Summary</h3>
            <div className="text-small" style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '8px' }}>
              <span style={{ color: 'var(--text-secondary)' }}>Items</span>
              <span>{lines.reduce((n, l) => n + l.quantity, 0)}</span>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', borderTop: '1px solid var(--border-subtle)', paddingTop: '12px', marginBottom: '20px' }}>
              <h3>Total</h3>
              <h3>{formatMoney(total, store.currency)}</h3>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
              <Button
                variant="primary"
                fullWidth
                disabled={busy || !customerName.trim() || (lines.length === 0 && !pending)}
                onClick={submit}
              >
                {busy ? 'Creating…' : 'Create Order'}
              </Button>
              {lines.length === 0 && !pending && (
                <p className="text-xs" style={{ color: 'var(--text-muted)', textAlign: 'center', margin: 0 }}>
                  Add at least one item.
                </p>
              )}
              <Button variant="secondary" fullWidth onClick={() => onNavigate('orders-all')}>
                Cancel
              </Button>
            </div>
          </div>
        </div>
      </div>

      <style>{`
        @media (max-width: 1024px) {
          div[style*="grid-template-columns: 1.6fr 1fr"] {
            grid-template-columns: minmax(0, 1fr) !important;
          }
        }
      `}</style>
    </div>
  );
}
