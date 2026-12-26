import { useCallback, useEffect, useRef, useState } from 'react';
import { FieldInput, FieldSelect } from '../Field';
import { UnsavedChangesDialog } from '../ConfirmDialog';
import { Button } from '../Button';
import { Card } from '../Card';
import { StorePreview } from '../StorePreview';
import { ShopPicture } from '../ShopPicture';
import { Upload, LogOut, Store, X, Loader2 } from 'lucide-react';
import { PhoneField } from '../PhoneField';
import { BUSINESS_TYPES, CURRENCIES, STORE_FIELD_TEXT } from '../../lib/storeFields';
import { validatePickedImage, IMAGE_RULE_TEXT, ALLOWED_IMAGE_ACCEPT } from '../../lib/image';
import { useSlugAvailability } from '../../lib/useSlugAvailability';
import { PALETTE } from '../../lib/palette';

interface CreateStoreProps {
  // Keep your UI fields, but App.tsx can still ignore the extra fields safely
  onComplete: (data: {
    name: string;
    category: string;
    color: string;
    // The chosen logo file, if any. Uploaded to the image host by the caller
    // only when the store is actually created - never on select - so an
    // abandoned or replaced pick never leaves an orphan behind.
    logoFile?: File | null;

    // extra fields (optional)
    currency?: string;
    phone?: string;
    storeLink?: string;
    storeLinkTouched?: boolean;
    streetAddress?: string;
    city?: string;
    postalCode?: string;
    operatingHours?: string;
  }) => void;

  onNavigate?: (screen: string) => void;

  // Register an unsaved-changes guard with the host (App) so leaving the create
  // screen with typed but unsaved fields prompts first. Only the dashboard
  // "stores-create" route passes this; onboarding step 1 does not.
  registerLeaveGuard?: (fn: ((intent: () => void) => boolean) | null) => void;

  // Onboarding (first store) passes this so the header shows a "Sign out"
  // button - a brand-new merchant with no store yet always has a way out.
  onSignOut?: () => void;

  // The logo pick held by the caller across onboarding steps, so a Back to
  // step 1 restores the preview. (A File can't live in the localStorage draft,
  // so a full refresh still clears it - an accepted trade-off.)
  initialLogoFile?: File | null;

  // Prefill the form when returning to this step (e.g. onboarding "Back"),
  // so nothing the merchant already typed is lost.
  initialData?: {
    name?: string;
    category?: string;
    color?: string;
    currency?: string;
    phone?: string;
    storeLink?: string;
    storeLinkTouched?: boolean;
    streetAddress?: string;
    city?: string;
    postalCode?: string;
    operatingHours?: string;
  };
}

const slugify = (input: string) => {
  return input
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9\s-]/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-');
};

// Theme swatches from the one shared palette (solid shade), so the store theme
// picker and the customer tag picker always offer the same set of hues.
const themeColors = PALETTE.map((c) => ({ name: c.name, color: c.solid }));


// Serialize the editable text fields to a stable string, for unsaved-change
// detection (the logo file is compared separately by reference).
function comparableStore(v: Record<string, string>): string {
  return JSON.stringify(v);
}

export function CreateStore({ onComplete, onNavigate, registerLeaveGuard, onSignOut, initialLogoFile, initialData }: CreateStoreProps) {
  const [storeName, setStoreName] = useState(initialData?.name || '');
  const [category, setCategory] = useState(initialData?.category || 'food');
  const [currency, setCurrency] = useState(initialData?.currency || 'SGD');
  const [selectedColor, setSelectedColor] = useState(initialData?.color || '#000000');
  const [phone, setPhone] = useState(initialData?.phone || '');
  const [storeLink, setStoreLink] = useState(initialData?.storeLink || '');
  // Only a direct edit to the link field stops auto-follow. We persist this
  // flag into the draft so it survives a Back round-trip - an auto-derived
  // link must NOT be mistaken for a user-customized one.
  const [storeLinkTouched, setStoreLinkTouched] = useState(!!initialData?.storeLinkTouched);
  const [streetAddress, setStreetAddress] = useState(initialData?.streetAddress || '');
  const [city, setCity] = useState(initialData?.city || '');
  const [postalCode, setPostalCode] = useState(initialData?.postalCode || '');
  const [operatingHours, setOperatingHours] = useState(initialData?.operatingHours || '');

  // Debounced, advisory availability of the chosen store link.
  const slugAvailability = useSlugAvailability(storeLink);

  // Logo: held locally as a File and previewed via an object URL. Nothing is
  // uploaded here - the caller uploads it only when the store is created, so a
  // discarded or replaced pick never reaches the image host.
  const [logoFile, setLogoFile] = useState<File | null>(initialLogoFile ?? null);
  const [logoPreview, setLogoPreview] = useState<string>('');
  const [logoError, setLogoError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Business Name is the one required field (matches the backend's @NotBlank).
  const [nameError, setNameError] = useState<string | null>(null);

  // Submit state - the logo re-encode + upload happens during this, so we show a
  // clear "Uploading…" cue rather than letting it feel stuck.
  const [submitting, setSubmitting] = useState(false);
  const mountedRef = useRef(true);
  useEffect(() => () => { mountedRef.current = false; }, []);

  // Unsaved-change tracking. Snapshot the starting field values once (the same
  // defaults/prefill the state is seeded with, so an untouched form is never
  // "dirty"), then compare the live form against it. `leaveIntent`, when set, is
  // the pending navigation the dialog runs once the user chooses.
  const [leaveIntent, setLeaveIntent] = useState<(() => void) | null>(null);
  const initialSnapshotRef = useRef(comparableStore({
    storeName: initialData?.name || '',
    category: initialData?.category || 'food',
    currency: initialData?.currency || 'SGD',
    selectedColor: initialData?.color || '#000000',
    phone: initialData?.phone || '',
    storeLink: initialData?.storeLink || '',
    streetAddress: initialData?.streetAddress || '',
    city: initialData?.city || '',
    postalCode: initialData?.postalCode || '',
    operatingHours: initialData?.operatingHours || '',
  }));
  const initialLogoRef = useRef<File | null>(initialLogoFile ?? null);
  const dirty =
    comparableStore({ storeName, category, currency, selectedColor, phone, storeLink, streetAddress, city, postalCode, operatingHours })
      !== initialSnapshotRef.current
    || logoFile !== initialLogoRef.current;
  const dirtyRef = useRef(false);
  useEffect(() => { dirtyRef.current = dirty; }, [dirty]);

  // Register a navigation guard with the host (only when one is provided, i.e. the
  // dashboard create route). While there are unsaved edits, any attempt to leave
  // (sidebar, phone bottom bar, store switcher, browser Back) opens the dialog
  // instead of navigating; the pending destination runs once the user chooses.
  const guard = useCallback((intent: () => void) => {
    if (!dirtyRef.current) return true;
    setLeaveIntent(() => intent);
    return false;
  }, []);
  useEffect(() => {
    if (!registerLeaveGuard) return;
    registerLeaveGuard(guard);
    return () => registerLeaveGuard(null);
  }, [registerLeaveGuard, guard]);

  // Native warning for a full page unload (refresh / tab close) while dirty.
  useEffect(() => {
    if (!registerLeaveGuard || !dirty) return;
    const handler = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = ''; };
    window.addEventListener('beforeunload', handler);
    return () => window.removeEventListener('beforeunload', handler);
  }, [registerLeaveGuard, dirty]);

  // Keep a live object-URL preview for the current File, revoking the old one.
  useEffect(() => {
    if (!logoFile) {
      setLogoPreview('');
      return;
    }
    const url = URL.createObjectURL(logoFile);
    setLogoPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [logoFile]);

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
    setLogoFile(file);
  };

  const removeLogo = () => {
    setLogoFile(null);
    setLogoError(null);
  };

  const handleCreateStore = async () => {
    if (!storeName.trim()) {
      setNameError('Business name is required.');
      return;
    }
    setSubmitting(true);
    try {
      await onComplete({
        name: storeName,
        category,
        color: selectedColor,
        logoFile,

        // extra fields (won’t break App.tsx)
        currency,
        phone,
        storeLink,
        storeLinkTouched,
        streetAddress,
        city,
        postalCode,
        operatingHours,
      });
    } finally {
      if (mountedRef.current) setSubmitting(false);
    }
  };

  // Unsaved-changes dialog actions (see the guard above). Cancel stays; Discard
  // leaves without creating; Save creates the store (which, on success, navigates
  // on its own via onComplete) and otherwise leaves the error on the form.
  const cancelLeave = () => setLeaveIntent(null);
  const discardAndLeave = () => {
    const go = leaveIntent;
    dirtyRef.current = false;
    setLeaveIntent(null);
    go?.();
  };
  const saveAndLeave = async () => {
    await handleCreateStore();
    if (mountedRef.current) setLeaveIntent(null);
  };

  return (
    <div>
      {/* Header */}
      <div style={{ marginBottom: '24px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '8px' }}>
          <div></div>

          {onSignOut && (
            <Button variant="ghost" onClick={onSignOut}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                <LogOut size={14} />
                Sign out
              </div>
            </Button>
          )}
        </div>

        <h1 style={{ marginBottom: '8px' }}>Create your store</h1>
        <p className="text-small" style={{ color: 'var(--text-secondary)' }}>
          Set up your storefront and start selling online
        </p>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 400px', gap: '32px' }}>
        {/* Left Column - Form */}
        <div>
          <Card>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
              {/* Store Logo */}
              <div>
                <label className="text-xs" style={{ color: 'var(--text-secondary)', display: 'block', marginBottom: '8px' }}>
                  Store logo
                </label>
                <div style={{ display: 'flex', alignItems: 'center', gap: '16px' }}>
                  {/* Avatar preview - the picked logo when set, else initials/colour. */}
                  <ShopPicture
                    size={64}
                    name={storeName}
                    logoUrl={logoPreview || undefined}
                    color={selectedColor}
                    alt="Store logo"
                    bordered
                    fallback={<Store size={26} color="white" />}
                  >
                    {submitting && logoFile && (
                      <div style={{ position: 'absolute', inset: 0, background: 'rgba(0,0,0,0.55)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                        <Loader2 size={20} color="white" style={{ animation: 'mo-spin 0.8s linear infinite' }} />
                      </div>
                    )}
                  </ShopPicture>

                  <input
                    ref={fileInputRef}
                    type="file"
                    accept={ALLOWED_IMAGE_ACCEPT}
                    onChange={handleLogoSelect}
                    style={{ display: 'none' }}
                  />
                  <Button variant="secondary" onClick={() => fileInputRef.current?.click()}>
                    <Upload size={16} /> {logoPreview ? 'Change logo' : 'Upload logo'}
                  </Button>
                  {logoPreview && (
                    <Button variant="ghost" onClick={removeLogo}>
                      <X size={16} /> Remove
                    </Button>
                  )}
                </div>
                {logoError ? (
                  <p className="text-xs" style={{ color: 'var(--error-color)', marginTop: '8px' }}>
                    {logoError}
                  </p>
                ) : (
                  <p className="text-xs" style={{ color: 'var(--text-muted)', marginTop: '8px' }}>
                    {IMAGE_RULE_TEXT}
                  </p>
                )}
              </div>

              <FieldInput
                label="Business Name"
                placeholder="e.g., Noodle House Delights"
                value={storeName}
                required
                error={nameError ?? undefined}
                onChange={(value) => {
                  setStoreName(value);
                  if (value.trim() !== '') setNameError(null);
                  if (value.trim() === '') {
                    // Clearing the name blanks the link and re-arms auto-follow,
                    // so auto and manual modes end in the same clean state.
                    setStoreLink('');
                    setStoreLinkTouched(false);
                  } else if (!storeLinkTouched) {
                    // Auto-track the store link from the name until the user edits it directly.
                    setStoreLink(slugify(value));
                  }
                }}
              />

              <FieldSelect
                label={STORE_FIELD_TEXT.businessTypeLabel}
                placeholder="Select business type"
                options={BUSINESS_TYPES}
                value={category}
                onChange={setCategory}
                helperText={STORE_FIELD_TEXT.businessTypeHelper}
              />

              <PhoneField
                label={STORE_FIELD_TEXT.phoneLabel}
                helperText={STORE_FIELD_TEXT.phoneHelper}
                value={phone}
                onChange={setPhone}
              />

              <div>
                <label className="text-xs" style={{ color: 'var(--text-secondary)', display: 'block', marginBottom: '8px' }}>
                  Store link
                </label>
                <div style={{ position: 'relative' }}>
                  <span
                    className="mo-field"
                    style={{
                      position: 'absolute',
                      left: '12px',
                      top: '50%',
                      transform: 'translateY(-50%)',
                      color: 'var(--text-muted)',
                    }}
                  >
                    manyorder.app/
                  </span>
                  <input
                    type="text"
                    placeholder="your-store-name"
                    value={storeLink}
                    onChange={(e) => {
                      const next = slugify(e.target.value);
                      setStoreLink(next);
                      // Emptying the field re-arms auto-follow; any non-empty
                      // edit marks the link as user-owned.
                      setStoreLinkTouched(next !== '');
                    }}
                    className="mo-field"
                    style={{
                      width: '100%',
                      height: '40px',
                      // Room for the "manyorder.app/" prefix at both 14px and 16px.
                      paddingLeft: '132px',
                      paddingRight: '12px',
                      border: '1px solid var(--border-strong)',
                      borderRadius: 'var(--radius-field)',
                      background: 'var(--bg-card)',
                      outline: 'none',
                    }}
                  />
                </div>
                <p className="text-xs" style={{ color: 'var(--text-muted)', marginTop: '4px' }}>
                  This is the link you share with customers.
                </p>
                {slugAvailability.status === 'available' && (
                  <p className="text-xs" style={{ color: 'var(--success-color, #10B981)', marginTop: '4px' }}>
                    {slugAvailability.message}
                  </p>
                )}
                {slugAvailability.status === 'unavailable' && (
                  <div style={{ marginTop: '4px' }}>
                    <p className="text-xs" style={{ color: 'var(--error-color)' }}>
                      {slugAvailability.message}
                    </p>
                    {slugAvailability.suggestions.length > 0 && (
                      <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', marginTop: '4px' }}>
                        {slugAvailability.suggestions.map((s) => (
                          <button
                            key={s}
                            type="button"
                            onClick={() => { setStoreLink(s); setStoreLinkTouched(true); }}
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
              </div>

              <FieldSelect
                label={STORE_FIELD_TEXT.currencyLabel}
                placeholder="Select currency"
                options={CURRENCIES}
                value={currency}
                onChange={setCurrency}
                helperText={STORE_FIELD_TEXT.currencyHelperEditable}
              />

              {/* Address & hours - shown on the storefront; editable later in Settings. */}
              <FieldInput
                label="Street address"
                placeholder="123 Main Street"
                value={streetAddress}
                onChange={setStreetAddress}
                helperText="Shown to customers on your storefront (optional)."
              />
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
                <FieldInput label="City" placeholder="Singapore" value={city} onChange={setCity} />
                <FieldInput label="Postal code" placeholder="123456" value={postalCode} onChange={setPostalCode} />
              </div>
              <FieldInput
                label="Operating hours"
                placeholder="e.g. Mon to Sat, 9am to 6pm · Closed Sun"
                value={operatingHours}
                onChange={setOperatingHours}
                helperText="Free text, shown on your storefront (optional)."
              />

              <div>
                <label className="text-xs" style={{ color: 'var(--text-secondary)', display: 'block', marginBottom: '8px' }}>
                  Theme color
                </label>
                <div style={{ display: 'flex', gap: '12px', flexWrap: 'wrap' }}>
                  {themeColors.map((theme) => (
                    <button
                      key={theme.color}
                      onClick={() => setSelectedColor(theme.color)}
                      style={{
                        width: '40px',
                        height: '40px',
                        borderRadius: '50%',
                        background: theme.color,
                        border: selectedColor === theme.color ? '3px solid var(--primary-solid)' : '2px solid var(--border-subtle)',
                        cursor: 'pointer',
                        transition: 'all 0.2s ease',
                      }}
                      title={theme.name}
                    />
                  ))}
                </div>
              </div>

              <div style={{ marginTop: '8px' }}>
                <Button fullWidth onClick={handleCreateStore} disabled={submitting}>
                  {submitting ? (logoFile ? 'Uploading…' : 'Creating store…') : 'Create store'}
                </Button>
              </div>
            </div>
          </Card>
        </div>

        {/* Right Column - Live Preview (the real shop view, driven by current values) */}
        <div style={{ position: 'sticky', top: '24px', alignSelf: 'start' }}>
          <StorePreview
            store={{
              name: storeName,
              storeDescription: null,
              logoUrl: logoPreview || null,
              themeColor: selectedColor,
              currency,
              phoneNumber: phone || null,
              address: [streetAddress, city, postalCode].map((s) => s.trim()).filter(Boolean).join(', ') || null,
              operatingHours: operatingHours || null,
            }}
            products={[]}
            caption={`manyorder.app/${storeLink || 'your-store-name'}`}
          />
        </div>
      </div>

      <style>{`
        @media (max-width: 1024px) {
          div[style*="grid-template-columns: 1fr 400px"] {
            grid-template-columns: minmax(0, 1fr) !important;
          }
          div[style*="position: sticky"] {
            position: static !important;
          }
        }
      `}</style>

      <UnsavedChangesDialog
        open={!!leaveIntent}
        saving={submitting}
        onSave={saveAndLeave}
        onDiscard={discardAndLeave}
        onCancel={cancelLeave}
      />
    </div>
  );
}
