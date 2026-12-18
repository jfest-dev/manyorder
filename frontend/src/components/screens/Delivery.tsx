import { useEffect, useState } from 'react';
import { Truck, MessageCircle, Check } from 'lucide-react';
import { Button } from '../Button';
import { Checkbox } from '../Checkbox';
import { FieldInput } from '../Field';
import { AutoTextarea } from '../AutoTextarea';
import { MoneyField } from '../MoneyField';
import { FormSkeleton, useSkeletonDelay } from '../Skeleton';
import { storesApi, StoreResponse, ApiError, type FulfilmentMode, type CheckoutMode } from '../../lib/api';
import { formatMoney } from '../../lib/currency';
import { DEFAULT_DELIVERY_TBC_MESSAGE } from '../../lib/delivery';

interface DeliveryProps {
  storeId: number;
  currency: string;
  /** Bubble the saved change up so the app can silently re-sync the store list. */
  onSaved?: () => void;
}

const SUCCESS_GREEN = '#16a34a';

const sectionCard: React.CSSProperties = {
  background: 'var(--bg-card)',
  borderRadius: 'var(--card-radius)',
  border: '1px solid var(--border-subtle)',
  padding: '24px',
};

const sectionLabel: React.CSSProperties = {
  fontSize: '12px', fontWeight: 700, letterSpacing: '0.04em', textTransform: 'uppercase',
  color: 'var(--text-muted)', marginBottom: '14px',
};

/** A framed choice row with a leading radio dot - used for the two delivery modes. */
function ChoiceRow({ selected, onSelect, title, desc, children }: {
  selected: boolean; onSelect: () => void; title: string; desc: string; children?: React.ReactNode;
}) {
  return (
    <div
      onClick={onSelect}
      style={{
        border: `1px solid ${selected ? 'var(--primary-solid)' : 'var(--border-strong)'}`,
        boxShadow: selected ? '0 0 0 1px var(--primary-solid)' : 'none',
        borderRadius: '12px', padding: '16px', cursor: 'pointer',
        background: selected ? 'color-mix(in srgb, var(--primary-solid) 4%, transparent)' : 'transparent',
        transition: 'border-color .15s ease, background .15s ease, box-shadow .15s ease',
      }}
    >
      <div style={{ display: 'flex', gap: '12px', alignItems: 'flex-start' }}>
        <span style={{
          width: '18px', height: '18px', borderRadius: '50%', flexShrink: 0, marginTop: '1px',
          border: `1px solid ${selected ? 'var(--primary-solid)' : 'var(--border-strong)'}`,
          display: 'flex', alignItems: 'center', justifyContent: 'center',
        }}>
          {selected && <span style={{ width: '8px', height: '8px', borderRadius: '50%', background: 'var(--primary-solid)' }} />}
        </span>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div className="text-small" style={{ fontWeight: 600, color: 'var(--text-primary)' }}>{title}</div>
          <div className="text-xs" style={{ color: 'var(--text-secondary)', marginTop: '2px', lineHeight: 1.45 }}>{desc}</div>
          {selected && children && (
            <div onClick={(e) => e.stopPropagation()} style={{ marginTop: '16px' }}>{children}</div>
          )}
        </div>
      </div>
    </div>
  );
}

/**
 * The dedicated Delivery screen (owner-only). Delivery fee has three modes,
 * mirroring the checkout/backend semantics:
 *   - "to be confirmed" (fee null) → resolved off-platform over WhatsApp, with an
 *     optional custom customer-facing message;
 *   - flat fee 0 → explicitly free delivery;
 *   - flat fee >0 → optionally waived once the cart subtotal reaches a threshold.
 * Saves through the absolute-semantics PATCH /delivery endpoint so switching back
 * to "to be confirmed" actually clears the fee to null.
 */
export function Delivery({ storeId, currency, onSaved }: DeliveryProps) {
  const [loading, setLoading] = useState(true);
  const [fulfilmentMode, setFulfilmentMode] = useState<FulfilmentMode>('BOTH');
  const [checkoutMode, setCheckoutMode] = useState<CheckoutMode>('APP_ONLY');
  const [chargeFee, setChargeFee] = useState(false);
  const [feeAmount, setFeeAmount] = useState<number | null>(null);
  const [freeOverEnabled, setFreeOverEnabled] = useState(false);
  const [threshold, setThreshold] = useState<number | null>(null);
  const [tbcMessage, setTbcMessage] = useState('');

  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState('');

  const load = async () => {
    setLoading(true);
    try {
      const s: StoreResponse = await storesApi.get(storeId);
      setFulfilmentMode(s.fulfilmentMode ?? 'BOTH');
      setCheckoutMode(s.checkoutMode ?? 'APP_ONLY');
      const feeConfigured = s.deliveryFee != null;
      setChargeFee(feeConfigured);
      setFeeAmount(feeConfigured ? s.deliveryFee : null);
      setFreeOverEnabled(s.freeDeliveryThreshold != null);
      setThreshold(s.freeDeliveryThreshold ?? null);
      setTbcMessage(s.deliveryToBeConfirmedMessage ?? '');
    } catch (e: any) {
      setError(e instanceof ApiError ? e.message : 'Could not load delivery settings.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [storeId]);

  const save = async () => {
    setError('');
    setSaved(false);

    let deliveryFee: number | null = null;
    if (chargeFee) {
      if (feeAmount === null || feeAmount < 0) {
        setError('Enter a valid delivery fee (0 or more).');
        return;
      }
      deliveryFee = feeAmount;
    }

    let freeDeliveryThreshold: number | null = null;
    if (chargeFee && (deliveryFee ?? 0) > 0 && freeOverEnabled) {
      if (threshold === null || threshold <= 0) {
        setError('Enter a valid free-delivery amount.');
        return;
      }
      freeDeliveryThreshold = threshold;
    }

    setSaving(true);
    try {
      await storesApi.updateDelivery(storeId, {
        deliveryFee,
        freeDeliveryThreshold,
        // Persist the custom wording regardless of mode so it's kept if they toggle back.
        deliveryToBeConfirmedMessage: tbcMessage.trim() || null,
        fulfilmentMode,
      });
      // Checkout mode lives on the generic store update, saved alongside delivery.
      await storesApi.update(storeId, { checkoutMode });
      onSaved?.();
      setSaved(true);
      window.setTimeout(() => setSaved(false), 3000);
    } catch (e: any) {
      setError(e instanceof ApiError ? e.message : 'Could not save delivery settings.');
    } finally {
      setSaving(false);
    }
  };

  const showFormSkeleton = useSkeletonDelay(loading);
  if (loading) {
    return showFormSkeleton ? <FormSkeleton /> : null;
  }

  const showThresholdRow = chargeFee && (feeAmount ?? 0) > 0;

  // A one-line preview of what the customer will see at checkout.
  let customerPreview: string;
  if (!chargeFee) {
    customerPreview = tbcMessage.trim() || DEFAULT_DELIVERY_TBC_MESSAGE;
  } else if ((feeAmount ?? 0) === 0) {
    customerPreview = 'Free delivery';
  } else if (freeOverEnabled && threshold) {
    customerPreview = `${formatMoney(feeAmount ?? 0, currency)} delivery · free over ${formatMoney(threshold, currency)}`;
  } else {
    customerPreview = `${formatMoney(feeAmount ?? 0, currency)} delivery`;
  }

  const offersDelivery = fulfilmentMode !== 'PICKUP_ONLY';
  const fulfilmentOptions: { mode: FulfilmentMode; title: string; desc: string }[] = [
    { mode: 'BOTH', title: 'Pickup & delivery', desc: 'Customers choose either pickup or delivery at checkout.' },
    { mode: 'PICKUP_ONLY', title: 'Pickup only', desc: 'Hide delivery. Customers can only collect their order.' },
    { mode: 'DELIVERY_ONLY', title: 'Delivery only', desc: 'Hide pickup. Every order is delivered.' },
  ];
  const checkoutOptions: { mode: CheckoutMode; title: string; desc: string }[] = [
    { mode: 'APP_ONLY', title: 'In-app checkout only', desc: 'Customers place the order on your storefront (the default).' },
    { mode: 'WHATSAPP_ONLY', title: 'WhatsApp only', desc: 'Customers send their order to you on WhatsApp; you turn it into an order.' },
    { mode: 'BOTH', title: 'Both', desc: 'Customers choose the in-app checkout or WhatsApp.' },
  ];

  return (
    <div>
      <div style={{ marginBottom: '24px' }}>
        <h1 style={{ marginBottom: '8px' }}>Delivery</h1>
        <p className="text-small" style={{ color: 'var(--text-secondary)' }}>
          Choose how customers receive their orders, and how delivery is charged.
        </p>
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: '24px', maxWidth: '640px' }}>
        {/* Fulfilment options */}
        <div style={sectionCard}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '20px' }}>
            <Truck size={18} style={{ color: 'var(--text-secondary)' }} />
            <h3 style={{ margin: 0 }}>Fulfilment options</h3>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
            {fulfilmentOptions.map((o) => (
              <ChoiceRow
                key={o.mode}
                selected={fulfilmentMode === o.mode}
                onSelect={() => setFulfilmentMode(o.mode)}
                title={o.title}
                desc={o.desc}
              />
            ))}
          </div>
        </div>

        {/* How customers order (in-app checkout, WhatsApp request, or both) */}
        <div style={sectionCard}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '8px' }}>
            <Truck size={18} style={{ color: 'var(--text-secondary)' }} />
            <h3 style={{ margin: 0 }}>How customers order</h3>
          </div>
          <p className="text-small" style={{ color: 'var(--text-secondary)', margin: '0 0 16px' }}>
            The WhatsApp option opens a chat pre-filled with the order. It needs a WhatsApp number on your store.
          </p>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
            {checkoutOptions.map((o) => (
              <ChoiceRow
                key={o.mode}
                selected={checkoutMode === o.mode}
                onSelect={() => setCheckoutMode(o.mode)}
                title={o.title}
                desc={o.desc}
              />
            ))}
          </div>
        </div>

        {offersDelivery && (
        <div style={sectionCard}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '20px' }}>
            <Truck size={18} style={{ color: 'var(--text-secondary)' }} />
            <h3 style={{ margin: 0 }}>How delivery is charged</h3>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
            {/* Mode 1: flat fee */}
            <ChoiceRow
              selected={chargeFee}
              onSelect={() => setChargeFee(true)}
              title="Charge a delivery fee"
              desc="A flat fee added at checkout. Set it to 0 for free delivery."
            >
              <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
                <MoneyField
                  label="Delivery fee"
                  currency={currency}
                  value={feeAmount}
                  onChange={setFeeAmount}
                  min={0}
                  helperText="Enter 0 to offer free delivery to everyone."
                />

                {showThresholdRow && (
                  <div style={{ borderTop: '1px solid var(--border-subtle)', paddingTop: '16px' }}>
                    <label style={{ display: 'flex', gap: '12px', alignItems: 'flex-start', cursor: 'pointer' }}>
                      <Checkbox checked={freeOverEnabled} onChange={setFreeOverEnabled} ariaLabel="Free delivery over a spend" style={{ marginTop: '3px' }} />
                      <span>
                        <span className="text-small" style={{ fontWeight: 600, display: 'block', color: 'var(--text-primary)' }}>Free delivery over a spend</span>
                        <span className="text-xs" style={{ color: 'var(--text-secondary)' }}>
                          Waive the fee once the order subtotal reaches the amount below.
                        </span>
                      </span>
                    </label>
                    {freeOverEnabled && (
                      <div style={{ marginTop: '12px', paddingLeft: '28px' }}>
                        <MoneyField
                          label="Free delivery when subtotal reaches"
                          currency={currency}
                          value={threshold}
                          onChange={setThreshold}
                          min={0}
                        />
                      </div>
                    )}
                  </div>
                )}
              </div>
            </ChoiceRow>

            {/* Mode 2: to be confirmed */}
            <ChoiceRow
              selected={!chargeFee}
              onSelect={() => setChargeFee(false)}
              title="Confirm the fee later (to be confirmed)"
              desc="Checkout shows an estimated total; you confirm the delivery fee with the customer over WhatsApp, then edit the order to add it."
            >
              <AutoTextarea
                label="Message shown to customers"
                value={tbcMessage}
                onChange={setTbcMessage}
                maxLength={500}
                ariaLabel="Message shown to customers"
                writeMore
                editorTitle="Delivery message"
                placeholder={DEFAULT_DELIVERY_TBC_MESSAGE}
                helperText="Optional. Leave blank to use the default wording. e.g. “Delivery fee depends on your location; we’ll confirm on WhatsApp.”"
              />
            </ChoiceRow>
          </div>
        </div>
        )}

        {/* What the customer sees (delivery pricing) */}
        {offersDelivery && (
        <div style={{ ...sectionCard, padding: '18px 24px' }}>
          <div style={sectionLabel}>At checkout, customers see</div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <MessageCircle size={16} style={{ color: 'var(--text-secondary)', flexShrink: 0 }} />
            <span className="text-small" style={{ color: 'var(--text-primary)', fontWeight: 500 }}>{customerPreview}</span>
          </div>
        </div>
        )}

        <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
          <Button variant="primary" onClick={save} disabled={saving}>
            {saving ? 'Saving…' : 'Save delivery settings'}
          </Button>
          {saved && (
            <span className="text-small" style={{ color: SUCCESS_GREEN, fontWeight: 500, display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
              <Check size={15} /> Saved
            </span>
          )}
          {error && <span className="text-small" style={{ color: 'var(--error-color)' }}>{error}</span>}
        </div>
      </div>
    </div>
  );
}
