import { Fragment, useEffect, useRef, useState } from 'react';
import { Upload, AlertTriangle, X, Loader2 } from 'lucide-react';
import { Button } from '../Button';
import { ToggleSwitch } from '../ToggleSwitch';
import { paymentOptionsForCurrency } from '../../lib/paymentOptions';
import { FieldInput, FieldSelect } from '../Field';
import { Checkbox } from '../Checkbox';
import { PasswordField } from '../PasswordField';
import { storesApi, uploadsApi, ordersApi, accountApi, productsApi, StoreResponse, ProductResponse, UpdateStorePayload, ApiError } from '../../lib/api';
import { StorePreview } from '../StorePreview';
import { ShopPicture } from '../ShopPicture';
import { AutoTextarea } from '../AutoTextarea';
import { FormSkeleton, useSkeletonDelay } from '../Skeleton';
import { validatePickedImage, IMAGE_RULE_TEXT, ALLOWED_IMAGE_ACCEPT } from '../../lib/image';
import { useConfirm } from '../ConfirmDialog';
import { AccountSettings } from './AccountSettings';
import { PhoneField } from '../PhoneField';
import { Toast } from '../Toast';
import { VerifiedBadge } from '../VerifiedBadge';
import { businessTypeOptions, CURRENCIES, STORE_FIELD_TEXT } from '../../lib/storeFields';
import { useSlugAvailability } from '../../lib/useSlugAvailability';
import { THEME_SOLIDS, isKnownThemeColor } from '../../lib/palette';

interface SettingsProps {
  storeId: number;
  onSaved: () => void;
  /** Called after the store is archived, so the app can refresh + switch away. */
  onArchived: () => void;
}

const THEME_COLORS = THEME_SOLIDS;

/** No success token in the design system; matches the weight of --error-color. */
const SUCCESS_GREEN = '#16a34a';

/** How long the store-email "Resend" button stays disabled after a send. */
const RESEND_COOLDOWN_SECONDS = 60;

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

function Toggle({ title, description, checked, onChange }: {
  title: string; description: string; checked: boolean; onChange: (v: boolean) => void;
}) {
  return (
    <label style={{ display: 'flex', gap: '12px', alignItems: 'flex-start', cursor: 'pointer', padding: '10px 0' }}>
      <Checkbox checked={checked} onChange={onChange} ariaLabel={title} style={{ marginTop: '3px' }} />
      <span>
        <span className="text-small" style={{ fontWeight: 600, display: 'block' }}>{title}</span>
        <span className="text-xs" style={{ color: 'var(--text-secondary)' }}>{description}</span>
      </span>
    </label>
  );
}

/** Per-card save button with an inline "Saved" confirmation (no popups). */
function SaveRow({ label, active, saved, error, disabled, onSave }: {
  label: string; active: boolean; saved: boolean; error: string; disabled?: boolean; onSave: () => void;
}) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: '12px', marginTop: '20px' }}>
      <Button variant="primary" onClick={onSave} disabled={active || disabled}>
        {active ? 'Saving…' : label}
      </Button>
      {saved && (
        <span className="text-small" style={{ color: SUCCESS_GREEN, fontWeight: 500 }}>Saved</span>
      )}
      {error && (
        <span className="text-small" style={{ color: 'var(--error-color)' }}>{error}</span>
      )}
    </div>
  );
}

// Fields each card owns - used for per-card dirty tracking.
const STORE_KEYS: (keyof UpdateStorePayload)[] =
  ['storeName', 'slug', 'storeEmail', 'storePhone', 'businessType', 'currency', 'themeColor', 'logoUrl', 'storeDescription'];
const PAYMENT_KEYS: (keyof UpdateStorePayload)[] = ['paymentInstruction'];
const ADDRESS_KEYS: (keyof UpdateStorePayload)[] = ['streetAddress', 'city', 'postalCode', 'operatingHours', 'showAddressInPreview'];
const NOTIFICATION_KEYS: (keyof UpdateStorePayload)[] = ['notifyNewOrderEmail', 'notifyLowStockEmail'];

export function Settings({ storeId, onSaved, onArchived }: SettingsProps) {
  const confirm = useConfirm();
  const [loading, setLoading] = useState(true);
  const [form, setForm] = useState<UpdateStorePayload>({});
  // Last-saved baseline; a card's Save button enables only when its fields diverge from this.
  const [savedForm, setSavedForm] = useState<UpdateStorePayload>({});
  const [slugTouchedFrom, setSlugTouchedFrom] = useState('');
  const [savedCurrency, setSavedCurrency] = useState('');
  const [savedName, setSavedName] = useState('');

  // Per-card save status - one card saving/confirming at a time.
  const [savingKey, setSavingKey] = useState<string | null>(null);
  const [savedKey, setSavedKey] = useState<string | null>(null);
  const [errorKey, setErrorKey] = useState<{ key: string; msg: string } | null>(null);

  // Settings has two tabs: the store's settings and the signed-in user's account.
  const [tab, setTab] = useState<'store' | 'account'>('store');
  // Whether the store has any orders yet: once it does, currency is locked.
  const [hasOrders, setHasOrders] = useState(false);
  // Payment options grid: which labels are on per fulfilment type. The map holds an
  // explicit on/off per option; a missing key reads as on (so a currency's new
  // option defaults on). Baselines drive the card's dirty state.
  const [paymentFulfilment, setPaymentFulfilment] = useState<string>('BOTH');
  const [pickupOn, setPickupOn] = useState<Record<string, boolean>>({});
  const [deliveryOn, setDeliveryOn] = useState<Record<string, boolean>>({});
  const [savedPickupEnabled, setSavedPickupEnabled] = useState<string[]>([]);
  const [savedDeliveryEnabled, setSavedDeliveryEnabled] = useState<string[]>([]);
  // Calm inline note when the merchant tries to turn off the last option in a column.
  const [paymentNote, setPaymentNote] = useState<string | null>(null);
  // Store email verification: the saved address's verified state + the send button.
  const [emailVerified, setEmailVerified] = useState(false);
  const [confirming, setConfirming] = useState(false);
  // The address a confirmation was last sent to (null = none sent this session),
  // and a resend cooldown that ticks down to 0 before "Resend" re-enables.
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [resendIn, setResendIn] = useState(0);
  const [emailToast, setEmailToast] = useState<string | null>(null);
  // A protected demo account cannot delete/archive a store; the action is hidden
  // (the server enforces this regardless).
  const [demo, setDemo] = useState(false);
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try { const a = await accountApi.me(); if (!cancelled) setDemo(a.demo); } catch { /* non-fatal */ }
    })();
    return () => { cancelled = true; };
  }, []);

  // Tick the resend cooldown down to zero.
  useEffect(() => {
    if (resendIn <= 0) return;
    const t = window.setInterval(() => setResendIn((n) => (n <= 1 ? 0 : n - 1)), 1000);
    return () => window.clearInterval(t);
  }, [resendIn]);

  // Mark a confirmation as just sent to `email` and start the cooldown.
  const startCooldown = (email: string) => { setSentTo(email); setResendIn(RESEND_COOLDOWN_SECONDS); };

  const sendEmailConfirmation = async () => {
    setConfirming(true);
    try {
      await storesApi.sendEmailConfirmation(storeId);
      startCooldown((form.storeEmail || '').trim());
      setEmailToast('Confirmation sent.');
      window.setTimeout(() => setEmailToast(null), 2400);
    } catch (e) {
      setEmailToast(e instanceof ApiError ? e.message : 'Could not send the confirmation.');
      window.setTimeout(() => setEmailToast(null), 3000);
    } finally {
      setConfirming(false);
    }
  };

  // Store logo (Store Details card). A newly picked file is held locally and
  // previewed via an object URL; it's uploaded only when the card is saved, so a
  // discarded pick never reaches the image host. form.logoUrl holds the SAVED
  // hosted URL ('' when the saved logo is staged for removal).
  const [pendingLogoFile, setPendingLogoFile] = useState<File | null>(null);
  const [logoPreview, setLogoPreview] = useState<string>('');
  const [logoError, setLogoError] = useState<string | null>(null);
  const logoInputRef = useRef<HTMLInputElement>(null);

  // The store's real products, for the live preview's product cards (the preview shows
  // the real shop with the store fields updated live as they're typed).
  const [storeProducts, setStoreProducts] = useState<ProductResponse[]>([]);
  useEffect(() => { productsApi.list(storeId).then(setStoreProducts).catch(() => setStoreProducts([])); }, [storeId]);

  // Danger Zone (delete store).
  const [showArchive, setShowArchive] = useState(false);
  const [confirmText, setConfirmText] = useState('');
  const [archivePassword, setArchivePassword] = useState('');
  const [archiveError, setArchiveError] = useState('');
  const [archiving, setArchiving] = useState(false);

  const load = async () => {
    setLoading(true);
    try {
      const s: StoreResponse = await storesApi.get(storeId);
      const next: UpdateStorePayload = {
        storeName: s.name,
        slug: s.slug,
        storeEmail: s.email ?? '',
        storePhone: s.phone ?? '',
        businessType: s.businessType ?? '',
        currency: s.currency,
        themeColor: s.themeColor ?? '#000000',
        logoUrl: s.logoUrl ?? '',
        storeDescription: s.storeDescription ?? '',
        operatingHours: s.operatingHours ?? '',
        paymentInstruction: s.paymentInstruction ?? '',
        streetAddress: s.streetAddress ?? '',
        city: s.city ?? '',
        postalCode: s.postalCode ?? '',
        notifyNewOrderEmail: s.notifyNewOrderEmail,
        notifyLowStockEmail: s.notifyLowStockEmail,
        showAddressInPreview: s.showAddressInPreview,
      };
      setForm(next);
      setSavedForm(next);
      setSlugTouchedFrom(s.slug);
      setSavedCurrency(s.currency);
      setSavedName(s.name);
      setEmailVerified(s.emailVerified);
      // Payment options grid: seed the on/off maps from the stored lists (empty =
      // all on) against the currency's full set, and record the enabled baselines.
      const allPay = s.paymentOptionsForCurrency ?? paymentOptionsForCurrency(s.currency);
      const toMap = (stored: string[]) => {
        const lower = new Set((stored ?? []).map((x) => x.toLowerCase()));
        const m: Record<string, boolean> = {};
        allPay.forEach((o) => { m[o] = (stored?.length ?? 0) === 0 ? true : lower.has(o.toLowerCase()); });
        return m;
      };
      const enabledOf = (m: Record<string, boolean>) => allPay.filter((o) => m[o]);
      const pk = toMap(s.pickupPaymentOptions);
      const dl = toMap(s.deliveryPaymentOptions);
      setPickupOn(pk);
      setDeliveryOn(dl);
      setSavedPickupEnabled(enabledOf(pk));
      setSavedDeliveryEnabled(enabledOf(dl));
      setPaymentFulfilment(s.fulfilmentMode);
      setPaymentNote(null);
      // Currency locks once the store has taken any order.
      ordersApi.list(storeId).then((os) => setHasOrders(os.length > 0)).catch(() => { /* leave editable */ });
    } catch (e: any) {
      setErrorKey({ key: 'store', msg: e?.message || 'Could not load store settings' });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [storeId]);

  const set = <K extends keyof UpdateStorePayload>(key: K, value: UpdateStorePayload[K]) =>
    setForm((prev) => ({ ...prev, [key]: value }));

  /** Save one card's slice via a partial PATCH, then flash an inline "Saved". */
  const saveCard = async (key: string, payload: UpdateStorePayload, after?: (result: StoreResponse) => void) => {
    setSavingKey(key);
    setErrorKey(null);
    setSavedKey((k) => (k === key ? null : k));
    try {
      const result = await storesApi.update(storeId, payload);
      onSaved();
      after?.(result);
      // Advance the baseline so this card's button returns to disabled.
      setSavedForm((prev) => ({ ...prev, ...payload }));
      setSavedKey(key);
      window.setTimeout(() => setSavedKey((k) => (k === key ? null : k)), 3000);
    } catch (e: any) {
      setErrorKey({ key, msg: e instanceof ApiError ? e.message : 'Could not save changes' });
    } finally {
      setSavingKey(null);
    }
  };

  const saveStore = async () => {
    if (!form.storeName?.trim()) {
      setErrorKey({ key: 'store', msg: 'Store name cannot be empty' });
      return;
    }
    // A store must always have a link. The backend silently ignores a blank slug
    // (leaving the old one), so block it here rather than let the clear vanish.
    if (!form.slug?.trim()) {
      setErrorKey({ key: 'store', msg: 'Store link is required' });
      return;
    }
    if (form.currency && form.currency !== savedCurrency) {
      const proceed = await confirm({
        title: 'Change currency?',
        message: "Changing currency does not convert your existing product prices. You'll need to update them manually. Continue?",
        confirmLabel: 'Continue',
      });
      if (!proceed) return;
    }

    // Deferred logo upload: a newly picked file reaches the image host only now,
    // as part of the save. If it fails, we stop before the PATCH so nothing is
    // half-applied. The old hosted logo (if any) is deleted server-side once the
    // new logoUrl is persisted.
    let logoUrl = form.logoUrl;
    if (pendingLogoFile) {
      setSavingKey('store');
      setErrorKey(null);
      try {
        logoUrl = (await uploadsApi.logo(pendingLogoFile)).url;
      } catch (err) {
        setErrorKey({ key: 'store', msg: err instanceof ApiError ? err.message : 'Couldn’t upload the image. Please try again.' });
        setSavingKey(null);
        return;
      }
    }

    const normalizedSlug = form.slug?.trim().toLowerCase();
    const emailChanged = norm(form.storeEmail) !== norm(savedForm.storeEmail);
    await saveCard('store', {
      storeName: form.storeName,
      slug: normalizedSlug,
      storeEmail: form.storeEmail,
      storePhone: form.storePhone,
      businessType: form.businessType,
      currency: form.currency,
      themeColor: form.themeColor,
      logoUrl,
      storeDescription: form.storeDescription,
    }, (result) => {
      // Reflect the real verified state from the save response, so an address that
      // equals the already-verified login email shows "Verified" with no refresh.
      setEmailVerified(result.emailVerified);
      // A changed address that is not already verified had a confirmation auto-sent
      // by the backend: show "Confirmation sent" with the resend cooldown running.
      if (emailChanged && !result.emailVerified && (result.email ?? '').trim() !== '') {
        startCooldown((result.email ?? '').trim());
      } else if (emailChanged) {
        setSentTo(null);
        setResendIn(0);
      }
      setSavedName(form.storeName?.trim() || '');
      setSavedCurrency(form.currency || '');
      setSlugTouchedFrom(normalizedSlug || '');
      if (normalizedSlug) setForm((p) => ({ ...p, slug: normalizedSlug }));
      // Adopt the freshly uploaded logo as the saved value and drop the pending file.
      setForm((p) => ({ ...p, logoUrl }));
      setPendingLogoFile(null);
    });
  };

  // Payment options grid derivations. The option set follows the saved currency so
  // it updates after a currency save; a column shows only when the store offers that mode.
  const paymentOptionsAll = paymentOptionsForCurrency(savedCurrency || form.currency || 'SGD');
  const offersPickup = paymentFulfilment !== 'DELIVERY_ONLY';
  const offersDelivery = paymentFulfilment !== 'PICKUP_ONLY';
  const pickupEnabled = paymentOptionsAll.filter((o) => pickupOn[o] ?? true);
  const deliveryEnabled = paymentOptionsAll.filter((o) => deliveryOn[o] ?? true);
  const sameList = (a: string[], b: string[]) => a.length === b.length && a.every((v, i) => v === b[i]);
  const paymentOptionsDirty =
    (offersPickup && !sameList(pickupEnabled, savedPickupEnabled)) ||
    (offersDelivery && !sameList(deliveryEnabled, savedDeliveryEnabled));

  // Toggle one option in one column, blocking the removal of the last one on.
  const togglePayment = (col: 'pickup' | 'delivery', option: string, next: boolean) => {
    const enabled = col === 'pickup' ? pickupEnabled : deliveryEnabled;
    const isOn = (col === 'pickup' ? pickupOn[option] : deliveryOn[option]) ?? true;
    if (!next && isOn && enabled.length <= 1) {
      setPaymentNote(`Keep at least one ${col} option on so customers can choose how to pay.`);
      return;
    }
    setPaymentNote(null);
    const setter = col === 'pickup' ? setPickupOn : setDeliveryOn;
    setter((prev) => ({ ...prev, [option]: next }));
  };

  const savePayment = () => saveCard('payment', {
    paymentInstruction: form.paymentInstruction,
    ...(offersPickup ? { pickupPaymentOptions: pickupEnabled } : {}),
    ...(offersDelivery ? { deliveryPaymentOptions: deliveryEnabled } : {}),
  }, () => {
    setSavedPickupEnabled(pickupEnabled);
    setSavedDeliveryEnabled(deliveryEnabled);
  });

  const saveAddress = () => saveCard('address', {
    streetAddress: form.streetAddress,
    city: form.city,
    postalCode: form.postalCode,
    operatingHours: form.operatingHours,
    showAddressInPreview: form.showAddressInPreview ?? true,
  });

  const saveNotifications = () => saveCard('notifications', {
    notifyNewOrderEmail: form.notifyNewOrderEmail ?? true,
    notifyLowStockEmail: form.notifyLowStockEmail ?? true,
  });

  // Live object-URL preview for a newly picked file (revokes the old one).
  useEffect(() => {
    if (!pendingLogoFile) {
      setLogoPreview('');
      return;
    }
    const url = URL.createObjectURL(pendingLogoFile);
    setLogoPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [pendingLogoFile]);

  const handleLogoSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = ''; // allow re-selecting the same file after an error
    if (!file) return;

    const invalid = validatePickedImage(file);
    if (invalid) {
      setLogoError(invalid);
      return;
    }
    setLogoError(null);
    setPendingLogoFile(file); // held locally; uploaded on Save
  };

  const removeLogo = () => {
    setLogoError(null);
    if (pendingLogoFile) {
      // Discard an unsaved pick - nothing was uploaded, so revert to the saved logo.
      setPendingLogoFile(null);
    } else {
      // Stage removal of the saved logo; Save persists '' and the server deletes the file.
      set('logoUrl', '');
    }
  };

  // A card is dirty when any field it owns differs from the last-saved baseline
  // (null/undefined normalized to '' so untouched empty fields never read dirty).
  const norm = (v: unknown) => (v === undefined || v === null ? '' : v);
  const isDirty = (keys: (keyof UpdateStorePayload)[]) =>
    keys.some((k) => norm(form[k]) !== norm(savedForm[k]));

  const nameMatches = confirmText.trim() === savedName;
  const canArchive = nameMatches && archivePassword.length > 0;

  const closeArchive = () => {
    if (archiving) return;
    setShowArchive(false);
    setConfirmText('');
    setArchivePassword('');
    setArchiveError('');
  };

  const archive = async () => {
    if (!canArchive) return;
    setArchiving(true);
    setArchiveError('');
    try {
      await storesApi.archive(storeId, archivePassword);
      onArchived();
    } catch (e: any) {
      // Wrong password (403) and any other failure surface inline; the modal
      // stays open and nothing is deleted.
      let msg = 'Could not delete store';
      if (e instanceof ApiError) {
        msg = e.status === 403 ? 'Incorrect password.' : e.message;
      }
      setArchiveError(msg);
      setArchiving(false);
    }
  };

  const slugChanged = (form.slug || '').trim().toLowerCase() !== slugTouchedFrom;
  // Advisory availability; ignore the store's own current slug so an unchanged link isn't flagged.
  const slugAvailability = useSlugAvailability(form.slug || '', slugTouchedFrom);

  const showFormSkeleton = useSkeletonDelay(loading);
  if (loading) {
    return showFormSkeleton ? <FormSkeleton /> : null;
  }

  // The store as the live preview should show it, from the form's CURRENT values.
  const previewStore = {
    name: form.storeName || '',
    storeDescription: form.storeDescription || null,
    logoUrl: logoPreview || form.logoUrl || null,
    themeColor: form.themeColor || null,
    currency: form.currency || 'SGD',
    phoneNumber: form.storePhone || null,
    address: [form.streetAddress, form.city, form.postalCode].map((s) => (s || '').trim()).filter(Boolean).join(', ') || null,
    operatingHours: form.operatingHours || null,
  };

  return (
    <div>
      <div style={{ marginBottom: '20px' }}>
        <h1 style={{ marginBottom: '8px' }}>Settings</h1>
        <p className="text-small" style={{ color: 'var(--text-secondary)' }}>
          Manage your store settings and preferences
        </p>
      </div>

      <div style={{ display: 'flex', gap: '8px', borderBottom: '1px solid var(--border-subtle)', marginBottom: '24px' }}>
        {(['store', 'account'] as const).map((t) => (
          <button key={t} type="button" onClick={() => setTab(t)}
            style={{ padding: '8px 14px', background: 'none', border: 'none', cursor: 'pointer', fontSize: '13px', fontWeight: 600,
              textTransform: 'capitalize', color: tab === t ? 'var(--text-primary)' : 'var(--text-secondary)',
              borderBottom: tab === t ? '2px solid var(--primary-solid)' : '2px solid transparent' }}>
            {t}
          </button>
        ))}
      </div>

      {tab === 'account' && <AccountSettings />}

      {tab === 'store' && (
      <div style={{ display: 'flex', gap: '32px', alignItems: 'flex-start', flexWrap: 'wrap' }}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: '24px', flex: '1 1 480px', minWidth: 0, maxWidth: '820px' }}>
        {/* Store details */}
        <div style={sectionCard}>
          <h3 style={{ marginBottom: '20px' }}>Store Details</h3>

          <div style={{ display: 'flex', alignItems: 'center', gap: '16px', marginBottom: '20px', flexWrap: 'wrap' }}>
            <ShopPicture
              size={72}
              name={form.storeName || 'S'}
              logoUrl={logoPreview || form.logoUrl}
              color={form.themeColor || '#000000'}
              alt="Store logo"
              imgWidth={144}
            >
              {savingKey === 'store' && pendingLogoFile && (
                <div style={{ position: 'absolute', inset: 0, background: 'rgba(0,0,0,0.55)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                  <Loader2 size={22} color="white" style={{ animation: 'mo-spin 0.8s linear infinite' }} />
                </div>
              )}
            </ShopPicture>
            <div>
              <input
                ref={logoInputRef}
                type="file"
                accept={ALLOWED_IMAGE_ACCEPT}
                onChange={handleLogoSelect}
                style={{ display: 'none' }}
              />
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                <Button variant="secondary" onClick={() => logoInputRef.current?.click()}>
                  <Upload size={16} /> {(logoPreview || form.logoUrl) ? 'Change logo' : 'Upload logo'}
                </Button>
                {(logoPreview || form.logoUrl) && (
                  <Button variant="ghost" onClick={removeLogo}>
                    <X size={16} /> Remove
                  </Button>
                )}
              </div>
              {logoError ? (
                <p className="text-xs" style={{ color: 'var(--error-color)', marginTop: '6px' }}>
                  {logoError}
                </p>
              ) : (
                <p className="text-xs" style={{ color: 'var(--text-muted)', marginTop: '6px' }}>
                  {IMAGE_RULE_TEXT}
                </p>
              )}
            </div>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
            <FieldInput label="Store Name" value={form.storeName || ''} onChange={(v) => set('storeName', v)} required />
            <FieldSelect
              label={STORE_FIELD_TEXT.businessTypeLabel}
              options={businessTypeOptions(form.businessType)}
              value={form.businessType || ''}
              onChange={(v) => set('businessType', v)}
              helperText={STORE_FIELD_TEXT.businessTypeHelper}
            />
            <FieldInput
              label="Email Address"
              type="email"
              value={form.storeEmail || ''}
              onChange={(v) => set('storeEmail', v)}
              autoComplete="off"
              helperText="Customer support and notifications email"
            />
            {(() => {
              const input = (form.storeEmail || '').trim();
              const changedUnsaved = norm(form.storeEmail) !== norm(savedForm.storeEmail);
              if (input === '') {
                return <p className="text-xs" style={{ color: 'var(--text-muted)', margin: '-8px 0 0' }}>Add a store email for store notifications.</p>;
              }
              if (emailVerified && !changedUnsaved) {
                return <VerifiedBadge verified className="text-xs" style={{ display: 'inline-flex', alignItems: 'center', gap: 4, marginTop: '-8px' }} />;
              }
              if (changedUnsaved) {
                return <p className="text-xs" style={{ color: 'var(--text-muted)', margin: '-8px 0 0' }}>Save to confirm this address.</p>;
              }
              const justSent = sentTo === input;
              return (
                <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 10, marginTop: '-8px' }}>
                  {justSent ? (
                    <>
                      <span className="text-xs" style={{ color: 'var(--text-secondary)' }}>Confirmation sent to {input}. Check your inbox.</span>
                      <button type="button" onClick={sendEmailConfirmation} disabled={confirming || resendIn > 0}
                        style={{ background: 'none', border: 'none', padding: 0, color: 'var(--primary-solid)', cursor: confirming || resendIn > 0 ? 'default' : 'pointer', fontWeight: 600, fontSize: '12px', opacity: confirming || resendIn > 0 ? 0.6 : 1 }}>
                        {confirming ? 'Sending…' : resendIn > 0 ? `Resend in ${resendIn}s` : 'Resend'}
                      </button>
                    </>
                  ) : (
                    <>
                      <span className="text-xs" style={{ color: 'var(--text-muted)' }}>Confirm this email to receive store notifications here.</span>
                      <button type="button" onClick={sendEmailConfirmation} disabled={confirming}
                        style={{ background: 'none', border: 'none', padding: 0, color: 'var(--primary-solid)', cursor: confirming ? 'default' : 'pointer', fontWeight: 600, fontSize: '12px', opacity: confirming ? 0.6 : 1 }}>
                        {confirming ? 'Sending…' : 'Send confirmation'}
                      </button>
                    </>
                  )}
                </div>
              );
            })()}
            <PhoneField
              label={STORE_FIELD_TEXT.phoneLabel}
              helperText={STORE_FIELD_TEXT.phoneHelper}
              value={form.storePhone || ''}
              onChange={(v) => set('storePhone', v)}
            />
            <FieldInput
              label="Store Link"
              value={form.slug || ''}
              onChange={(v) => set('slug', v)}
              helperText={
                slugChanged
                  ? `manyorder.app/${form.slug || 'your-store'} · changing your store link breaks links you've already shared`
                  : `manyorder.app/${form.slug || 'your-store'} · the link you share with customers`
              }
            />
            {slugAvailability.status === 'available' && (
              <p className="text-xs" style={{ color: 'var(--success-color, #10B981)', marginTop: '-8px' }}>
                {slugAvailability.message}
              </p>
            )}
            {slugAvailability.status === 'unavailable' && (
              <div style={{ marginTop: '-8px' }}>
                <p className="text-xs" style={{ color: 'var(--error-color)' }}>{slugAvailability.message}</p>
                {slugAvailability.suggestions.length > 0 && (
                  <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', marginTop: '4px' }}>
                    {slugAvailability.suggestions.map((s) => (
                      <button
                        key={s}
                        type="button"
                        onClick={() => set('slug', s)}
                        style={{
                          fontSize: '12px', padding: '2px 8px', borderRadius: 'var(--radius-field)',
                          border: '1px solid var(--border-strong)', background: 'var(--bg-card)', cursor: 'pointer',
                        }}
                      >
                        {s}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}
            {hasOrders ? (
              <div>
                <label className="text-xs" style={{ color: 'var(--text-secondary)', display: 'block', marginBottom: '8px' }}>
                  {STORE_FIELD_TEXT.currencyLabel}
                </label>
                <input
                  value={(CURRENCIES.find((c) => c.value === form.currency)?.label) ?? form.currency ?? ''}
                  readOnly aria-label="Currency"
                  className="mo-field"
                  style={{ width: '100%', height: '40px', padding: '0 12px', border: '1px solid var(--border-subtle)',
                    borderRadius: 'var(--radius-field)', background: 'var(--bg-card-subtle)', color: 'var(--text-secondary)',
                    outline: 'none' }}
                />
                <p className="text-xs" style={{ color: 'var(--text-muted)', marginTop: '6px' }}>
                  {STORE_FIELD_TEXT.currencyHelperLocked}
                </p>
              </div>
            ) : (
              <FieldSelect
                label={STORE_FIELD_TEXT.currencyLabel}
                options={CURRENCIES}
                value={form.currency || 'SGD'}
                onChange={(v) => set('currency', v)}
                helperText={STORE_FIELD_TEXT.currencyHelperEditable}
              />
            )}
            <div>
              <p className="text-small" style={{ fontWeight: 500, marginBottom: '8px' }}>Theme color</p>
              <div style={{ display: 'flex', gap: '10px', alignItems: 'center', flexWrap: 'wrap' }}>
                {THEME_COLORS.map((c) => (
                  <button
                    key={c}
                    onClick={() => set('themeColor', c)}
                    style={{
                      width: '40px', height: '40px', borderRadius: '50%', background: c, cursor: 'pointer',
                      border: 'none',
                      outline: form.themeColor === c ? '2px solid var(--primary-solid)' : 'none',
                      outlineOffset: '3px',
                    }}
                  />
                ))}
                {/* A saved colour outside the palette is shown as Custom and left as is. */}
                {form.themeColor && !isKnownThemeColor(form.themeColor) && (
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: '8px' }}>
                    <span style={{ width: '40px', height: '40px', borderRadius: '50%', background: form.themeColor,
                      border: 'none', outline: '2px solid var(--primary-solid)', outlineOffset: '3px' }} />
                    <span className="text-xs" style={{ color: 'var(--text-secondary)' }}>Custom</span>
                  </span>
                )}
              </div>
              <p className="text-xs" style={{ color: 'var(--text-secondary)', marginTop: '8px' }}>
                Buttons use this colour with white text.
              </p>
            </div>
            <div>
              <p className="text-small" style={{ fontWeight: 500, marginBottom: '6px' }}>Store Description</p>
              <AutoTextarea
                value={form.storeDescription || ''}
                onChange={(v) => set('storeDescription', v)}
                maxLength={200}
                ariaLabel="Store Description"
                writeMore
                editorTitle="Store description"
              />
            </div>
          </div>

          <SaveRow
            label="Save"
            active={savingKey === 'store'}
            saved={savedKey === 'store'}
            error={errorKey?.key === 'store' ? errorKey.msg : ''}
            disabled={!isDirty(STORE_KEYS) && !pendingLogoFile}
            onSave={saveStore}
          />
        </div>

        {/* Payment */}
        <div style={sectionCard}>
          <h3 style={{ marginBottom: '4px' }}>Payment options</h3>
          <p className="text-small" style={{ color: 'var(--text-secondary)', marginBottom: '16px' }}>
            Choose which payment options customers can pick at checkout.
          </p>
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: `1fr${offersPickup ? ' auto' : ''}${offersDelivery ? ' auto' : ''}`,
              columnGap: '24px', rowGap: '10px', alignItems: 'center',
            }}
          >
            <span />
            {offersPickup && (
              <span className="text-xs" style={{ color: 'var(--text-secondary)', fontWeight: 600, textAlign: 'center' }}>Pickup</span>
            )}
            {offersDelivery && (
              <span className="text-xs" style={{ color: 'var(--text-secondary)', fontWeight: 600, textAlign: 'center' }}>Delivery</span>
            )}
            {paymentOptionsAll.map((o) => (
              <Fragment key={o}>
                <span className="text-small" style={{ color: 'var(--text-primary)' }}>{o}</span>
                {offersPickup && (
                  <div style={{ display: 'flex', justifyContent: 'center' }}>
                    <ToggleSwitch hideLabel label={`${o} for pickup`} checked={pickupOn[o] ?? true} onChange={(v) => togglePayment('pickup', o, v)} />
                  </div>
                )}
                {offersDelivery && (
                  <div style={{ display: 'flex', justifyContent: 'center' }}>
                    <ToggleSwitch hideLabel label={`${o} for delivery`} checked={deliveryOn[o] ?? true} onChange={(v) => togglePayment('delivery', o, v)} />
                  </div>
                )}
              </Fragment>
            ))}
          </div>
          {paymentNote && (
            <p className="text-small" style={{ color: 'var(--text-secondary)', marginTop: '12px' }}>{paymentNote}</p>
          )}

          <h3 style={{ marginTop: '24px', marginBottom: '4px' }}>Payment Instruction</h3>
          <p className="text-small" style={{ color: 'var(--text-secondary)', marginBottom: '16px' }}>
            Shown to customers at checkout.
          </p>
          <AutoTextarea
            value={form.paymentInstruction || ''}
            onChange={(v) => set('paymentInstruction', v)}
            maxLength={1000}
            placeholder="e.g. PayNow to +65 8123 4567 and upload the receipt, or pay cash on pickup."
            ariaLabel="Payment Instruction"
            writeMore
            editorTitle="Payment instruction"
          />
          <SaveRow
            label="Save"
            active={savingKey === 'payment'}
            saved={savedKey === 'payment'}
            error={errorKey?.key === 'payment' ? errorKey.msg : ''}
            disabled={!isDirty(PAYMENT_KEYS) && !paymentOptionsDirty}
            onSave={savePayment}
          />
        </div>

        {/* Address & hours */}
        <div style={sectionCard}>
          <h3 style={{ marginBottom: '20px' }}>Store Address & Hours</h3>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
            <FieldInput label="Street address" placeholder="123 Main Street" value={form.streetAddress || ''} onChange={(v) => set('streetAddress', v)} helperText="Shown to customers on your storefront." />
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px' }}>
              <FieldInput label="City" placeholder="Singapore" value={form.city || ''} onChange={(v) => set('city', v)} />
              <FieldInput label="Postal code" placeholder="123456" value={form.postalCode || ''} onChange={(v) => set('postalCode', v)} />
            </div>
            <FieldInput label="Operating hours" placeholder="e.g. Mon to Sat, 9am to 6pm · Closed Sun" value={form.operatingHours || ''} onChange={(v) => set('operatingHours', v)} helperText="Free text, shown on your storefront." />
            <Toggle
              title="Show my address when my link is shared"
              description="Includes your store address on the preview card when your link is shared in chat or on social media."
              checked={form.showAddressInPreview ?? true}
              onChange={(v) => set('showAddressInPreview', v)}
            />
          </div>
          <SaveRow
            label="Save"
            active={savingKey === 'address'}
            saved={savedKey === 'address'}
            error={errorKey?.key === 'address' ? errorKey.msg : ''}
            disabled={!isDirty(ADDRESS_KEYS)}
            onSave={saveAddress}
          />
        </div>

        {/* Notifications */}
        <div style={sectionCard}>
          <h3 style={{ marginBottom: '4px' }}>Notifications</h3>
          <p className="text-small" style={{ color: 'var(--text-secondary)', marginBottom: '16px' }}>
            Get notified via email when important events happen in your store
          </p>

          <p className="text-small" style={{ fontWeight: 600, marginBottom: '4px' }}>Email Notifications</p>
          <Toggle
            title="New orders"
            description="Email me when a customer places an order"
            checked={form.notifyNewOrderEmail ?? true}
            onChange={(v) => set('notifyNewOrderEmail', v)}
          />
          <Toggle
            title="Low inventory alerts"
            description="Email me when a product drops to 5 or fewer in stock"
            checked={form.notifyLowStockEmail ?? true}
            onChange={(v) => set('notifyLowStockEmail', v)}
          />

          <SaveRow
            label="Save"
            active={savingKey === 'notifications'}
            saved={savedKey === 'notifications'}
            error={errorKey?.key === 'notifications' ? errorKey.msg : ''}
            disabled={!isDirty(NOTIFICATION_KEYS)}
            onSave={saveNotifications}
          />
        </div>

        {/* Danger zone */}
        <div style={{ ...sectionCard, border: '1px solid var(--error-color)', marginBottom: '24px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '8px' }}>
            <AlertTriangle size={18} style={{ color: 'var(--error-color)' }} />
            <h3 style={{ color: 'var(--error-color)' }}>Danger Zone</h3>
          </div>
          <p className="text-small" style={{ color: 'var(--text-secondary)', marginBottom: '16px' }}>
            This permanently deletes the store, including all its orders, products, and customers.
            This action cannot be undone.
          </p>
          {demo ? (
            <p className="text-small" style={{ fontWeight: 600 }}>This is a demo account.</p>
          ) : (
            <Button variant="secondary" onClick={() => setShowArchive(true)}>
              <span style={{ color: 'var(--error-color)', fontWeight: 600 }}>Delete this store</span>
            </Button>
          )}
        </div>
        </div>
        <div style={{ position: 'sticky', top: '24px', margin: '0 auto' }}>
          <StorePreview store={previewStore} products={storeProducts} />
        </div>
      </div>
      )}

      {showArchive && (
        <div
          onClick={closeArchive}
          style={{
            position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.5)', zIndex: 1000,
            display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '20px',
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              background: 'var(--bg-card)', borderRadius: 'var(--card-radius)',
              border: '1px solid var(--border-subtle)', padding: '24px',
              width: '100%', maxWidth: '440px',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '12px' }}>
              <AlertTriangle size={20} style={{ color: 'var(--error-color)' }} />
              <h3>Delete “{savedName}”?</h3>
            </div>
            <p className="text-small" style={{ color: 'var(--text-secondary)', marginBottom: '16px' }}>
              This will permanently delete the store and everything in it. This action cannot be
              undone. To confirm, type the store name <strong>{savedName}</strong> and re-enter your
              password below.
            </p>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
              <FieldInput
                label="Store name"
                value={confirmText}
                onChange={setConfirmText}
                placeholder={savedName}
              />
              <PasswordField
                label="Confirm your password"
                value={archivePassword}
                onChange={(v) => {
                  setArchivePassword(v);
                  if (archiveError) setArchiveError('');
                }}
                placeholder="Your account password"
                error={archiveError || undefined}
              />
            </div>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '12px', marginTop: '20px' }}>
              <Button variant="secondary" onClick={closeArchive} disabled={archiving}>Cancel</Button>
              <Button
                variant="primary"
                onClick={archive}
                disabled={archiving || !canArchive}
              >
                {archiving ? 'Deleting…' : 'Delete store'}
              </Button>
            </div>
          </div>
        </div>
      )}

      {emailToast && <Toast message={emailToast} />}
    </div>
  );
}
