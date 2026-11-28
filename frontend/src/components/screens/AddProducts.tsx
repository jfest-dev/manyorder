import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Plus, Upload, X, Check } from 'lucide-react';
import { FieldInput } from '../Field';
import { AutoTextarea } from '../AutoTextarea';
import { MoneyField } from '../MoneyField';
import { DatePicker } from '../DatePicker';
import { PreorderScheduleFields } from '../PreorderScheduleFields';
import { ToggleSwitch } from '../ToggleSwitch';
import { Button } from '../Button';
import { Card } from '../Card';
import { CategorySelect } from '../CategorySelect';
import { ModifierGroupsEditor } from '../ModifierGroupsEditor';
import { ProductDetailView } from '../storefront/ProductDetailView';
import { storefrontTheme } from '../storefront/storefrontTheme';
import { toPreviewProduct } from '../../lib/previewProduct';
import { formatMoney, priceLimits } from '../../lib/currency';
import { validatePickedImage, IMAGE_RULE_TEXT, ALLOWED_IMAGE_ACCEPT } from '../../lib/image';
import { editorGroupsToInputs, editorGroupsToViews, validateEditorGroups, type EditorGroup } from '../../lib/modifiers';
import { productsApi, categoriesApi, CreateProductPayload, CategoryResponse, ApiError } from '../../lib/api';
import { useConfirm } from '../ConfirmDialog';

interface Product {
  id: string; // local form id
  name: string;
  price: number | null;
  salePrice: number | null;
  saleStart: string; // yyyy-MM-dd, '' = open-ended
  saleEnd: string;   // yyyy-MM-dd, '' = open-ended
  description: string;
  categoryId: string; // selected category id as string; '' = no category
  quantity: string;
  sku: string;
  preOrder: boolean;
  readyDate: string;
  readyTimeStart: string;
  readyTimeEnd: string;
  note: string;
  modifierGroups: EditorGroup[];
  photoFile?: File;
  photoPreview?: string;
}

type FieldErrors = { name?: string; price?: string; salePrice?: string; quantity?: string };

interface AddProductsProps {
  /** The store products are created against. Always present now - onboarding
   *  step 2 creates the store up front, so it uses the same backend flow as the
   *  dashboard rather than a separate local-draft path. */
  storeId: number;
  storeName?: string;
  storeLink?: string;
  storeColor?: string;
  currency?: string;
  showHeader?: boolean;
  onNavigate?: (screen: string) => void;
  /** Onboarding only: shown as a "Finish setup → dashboard" action (products are
   *  already persisted as they're added). Absent in the dashboard. */
  onFinish?: () => void;
  /** Register an unsaved-changes guard with the host; it intercepts navigation. */
  registerLeaveGuard?: (fn: ((intent: () => void) => boolean) | null) => void;
}

const blank = (id: string): Product => ({
  id, name: '', price: null, salePrice: null, saleStart: '', saleEnd: '', description: '', categoryId: '', quantity: '',
  sku: '', preOrder: false, readyDate: '', readyTimeStart: '', readyTimeEnd: '', note: '', modifierGroups: [],
  photoFile: undefined, photoPreview: undefined,
});

export function AddProducts({
  storeId,
  storeName = 'My Store',
  storeColor = '#000000',
  currency = 'sgd',
  showHeader = true,
  onNavigate,
  onFinish,
  registerLeaveGuard,
}: AddProductsProps) {
  const confirm = useConfirm();
  const dirtyRef = useRef(false);
  // Draft persistence: only IN-PROGRESS (unsaved) rows survive a refresh /
  // accidental nav — text/schedule fields, not photos (File objects). Once a row
  // is created it is dropped from the draft (see the persist effect below), so a
  // saved product never resurrects as a stale, disabled "Added" row on the next
  // visit. `saved` is session-only: it is neither persisted nor restored. The
  // key is versioned so older drafts (which stored saved rows) are ignored.
  const draftKey = `manyorder_adddraft_v2_${storeId}`;
  const readDraft = (): { products?: Product[] } | null => {
    try { const raw = sessionStorage.getItem(draftKey); return raw ? JSON.parse(raw) : null; } catch { return null; }
  };
  const [products, setProducts] = useState<Product[]>(() => {
    const d = readDraft();
    return d?.products && d.products.length > 0 ? d.products : [blank('1')];
  });
  const [saved, setSaved] = useState<Record<string, boolean>>({}); // form id -> created this session (not persisted)
  // Which product row the preview follows: the one being edited (last focused),
  // falling back to the first row with any content, then the first row.
  const [focusedId, setFocusedId] = useState<string | null>(null);
  const [savingId, setSavingId] = useState<string | null>(null);
  const [errors, setErrors] = useState<Record<string, FieldErrors>>({});
  const [formError, setFormError] = useState<Record<string, string>>({});

  const limits = priceLimits(currency);

  // Category names (id -> name), resolved once, so the preview can show a product's
  // category the way the real shop does. Fetched here rather than through each row's
  // CategorySelect to keep the preview mapping a pure, render-stable lookup.
  const [categories, setCategories] = useState<CategoryResponse[]>([]);
  useEffect(() => { categoriesApi.list(storeId).then(setCategories).catch(() => setCategories([])); }, [storeId]);
  const categoryNameById = useMemo(() => {
    const m = new Map<string, string>();
    categories.forEach((c) => m.set(String(c.id), c.name));
    return m;
  }, [categories]);

  const addProduct = () => setProducts((prev) => [...prev, blank(Date.now().toString())]);

  const removeProduct = (id: string) => {
    if (products.length <= 1) return;
    setProducts((prev) => {
      const p = prev.find((x) => x.id === id);
      if (p?.photoPreview) URL.revokeObjectURL(p.photoPreview);
      return prev.filter((x) => x.id !== id);
    });
    setSaved((s) => { const n = { ...s }; delete n[id]; return n; });
    setErrors((e) => { const n = { ...e }; delete n[id]; return n; });
    setFormError((e) => { const n = { ...e }; delete n[id]; return n; });
  };

  const validateProduct = (p: Product): FieldErrors => {
    const errs: FieldErrors = {};
    if (!p.name.trim()) errs.name = 'Product name is required.';
    if (p.price === null) errs.price = 'Price is required.';
    else if (p.price < limits.min) errs.price = 'Price must be greater than 0.';
    else if (p.price > limits.max) errs.price = `Price can't exceed ${formatMoney(limits.max, currency)}.`;
    if (p.salePrice != null && p.price != null && p.salePrice >= p.price) {
      errs.salePrice = 'Sale price must be below the regular price.';
    }
    if (p.salePrice != null && p.saleStart && p.saleEnd && p.saleStart > p.saleEnd) {
      errs.salePrice = 'Sale start must be before the sale end.';
    }
    if (p.quantity.trim() !== '') {
      const qty = Number(p.quantity);
      if (!Number.isInteger(qty) || qty < 0) errs.quantity = 'Stock must be a whole number of 0 or more.';
    }
    return errs;
  };

  const hasErrors = (e?: FieldErrors) => !!e && Object.keys(e).length > 0;

  const patch = (id: string, changes: Partial<Product>) =>
    setProducts((prev) => prev.map((p) => (p.id === id ? { ...p, ...changes } : p)));

  const update = (id: string, field: keyof Product, value: string | boolean) => {
    patch(id, { [field]: value } as Partial<Product>);
  };

  const selectPhoto = (id: string, e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const invalid = validatePickedImage(file);
    if (invalid) { setFormError((s) => ({ ...s, [id]: invalid })); return; }
    setFormError((s) => { const n = { ...s }; delete n[id]; return n; });
    setProducts((prev) => prev.map((p) => {
      if (p.id !== id) return p;
      if (p.photoPreview) URL.revokeObjectURL(p.photoPreview);
      return { ...p, photoFile: file, photoPreview: URL.createObjectURL(file) };
    }));
  };

  const removePhoto = (id: string) => {
    setProducts((prev) => prev.map((p) => {
      if (p.id !== id) return p;
      if (p.photoPreview) URL.revokeObjectURL(p.photoPreview);
      return { ...p, photoFile: undefined, photoPreview: undefined };
    }));
  };

  const saveProduct = async (product: Product) => {
    if (saved[product.id] || savingId) return;
    const errs = validateProduct(product);
    setErrors((prev) => ({ ...prev, [product.id]: errs }));
    if (hasErrors(errs)) return;

    const modifierError = validateEditorGroups(product.modifierGroups);
    if (modifierError) { setFormError((s) => ({ ...s, [product.id]: modifierError })); return; }

    setSavingId(product.id);
    setFormError((s) => { const n = { ...s }; delete n[product.id]; return n; });
    try {
      const payload: CreateProductPayload = {
        name: product.name.trim(),
        description: product.description.trim() || undefined,
        price: product.price ?? 0, // validated non-null before we reach here
        salePrice: product.salePrice ?? undefined,
        saleStartsAt: product.salePrice != null && product.saleStart ? `${product.saleStart}T00:00:00` : undefined,
        saleEndsAt: product.salePrice != null && product.saleEnd ? `${product.saleEnd}T23:59:59` : undefined,
        categoryId: product.categoryId ? Number(product.categoryId) : undefined,
        stock: product.quantity.trim() === '' ? 0 : parseInt(product.quantity, 10),
        sku: product.sku.trim() || undefined,
        preOrder: product.preOrder,
        preOrderReadyDate: product.preOrder && product.readyDate ? product.readyDate : undefined,
        preOrderReadyTimeStart: product.preOrder && product.readyTimeStart ? product.readyTimeStart : undefined,
        preOrderReadyTimeEnd: product.preOrder && product.readyTimeEnd ? product.readyTimeEnd : undefined,
        preOrderNote: product.preOrder && product.note.trim() ? product.note.trim() : undefined,
        modifierGroups: product.modifierGroups.length ? editorGroupsToInputs(product.modifierGroups) : undefined,
      };
      const created = await productsApi.create(storeId, payload);

      // Deferred photo: upload to the new product's folder, then attach it.
      if (product.photoFile) {
        const { url } = await productsApi.uploadPhoto(storeId, created.id, product.photoFile);
        await productsApi.update(storeId, created.id, { photoUrl: url });
      }
      setSaved((s) => ({ ...s, [product.id]: true }));
    } catch (e: any) {
      setFormError((s) => ({ ...s, [product.id]: e instanceof ApiError ? e.message : 'Could not save product' }));
    } finally {
      setSavingId(null);
    }
  };

  // Persist only in-progress (unsaved) rows, minus their File-backed photo fields.
  // Already-created rows are excluded so a saved product never comes back as a
  // stale draft; when nothing is in progress, the draft is cleared entirely.
  useEffect(() => {
    try {
      const persistable = products
        .filter((p) => !saved[p.id])
        .map(({ photoFile, photoPreview, ...rest }) => rest);
      if (persistable.length === 0) sessionStorage.removeItem(draftKey);
      else sessionStorage.setItem(draftKey, JSON.stringify({ products: persistable }));
    } catch { /* storage full - draft is best-effort */ }
  }, [draftKey, products, saved]);

  const clearDraft = () => { try { sessionStorage.removeItem(draftKey); } catch { /* ignore */ } };

  const savedList = useMemo(() => products.filter((p) => saved[p.id]), [products, saved]);

  // Unsaved-change guard: any in-progress row (not yet "Added") that has real
  // content counts. Unlike Edit Product there's no single save, so leaving offers
  // a plain Discard/Keep-editing confirm rather than a Save/Discard/Cancel choice.
  const rowHasContent = (p: Product) =>
    p.name.trim() !== '' || p.price !== null || p.description.trim() !== '' ||
    p.sku.trim() !== '' || p.quantity.trim() !== '' || p.note.trim() !== '' ||
    p.preOrder || p.readyDate !== '' || p.modifierGroups.length > 0 || !!p.photoFile;
  const dirty = products.some((p) => !saved[p.id] && rowHasContent(p));
  useEffect(() => { dirtyRef.current = dirty; }, [dirty]);

  const guard = useCallback((intent: () => void) => {
    if (!dirtyRef.current) return true;
    confirm({
      title: 'Unsaved products',
      message: "You have products you haven't added yet. Leave without adding them?",
      confirmLabel: 'Leave',
      cancelLabel: 'Keep editing',
      tone: 'danger',
    }).then((ok) => { if (ok) { dirtyRef.current = false; intent(); } });
    return false;
  }, [confirm]);
  useEffect(() => {
    registerLeaveGuard?.(guard);
    return () => registerLeaveGuard?.(null);
  }, [registerLeaveGuard, guard]);

  useEffect(() => {
    if (!dirty) return;
    const handler = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = ''; };
    window.addEventListener('beforeunload', handler);
    return () => window.removeEventListener('beforeunload', handler);
  }, [dirty]);
  // The preview mirrors what you're typing: every row with any content, saved or
  // not - so pre-order times, price, name etc. update live, not only after Save.
  // The product whose page the preview shows: the row being edited, else the first
  // row with content, else the first row. Built into the shop's ProductResponse shape
  // (including live option groups) so the preview is the real product page.
  const previewProduct = useMemo(() => {
    const target =
      products.find((p) => p.id === focusedId) ??
      products.find((p) => p.name.trim() !== '' || p.price !== null) ??
      products[0];
    if (!target) return null;
    const base = toPreviewProduct({
      name: target.name, description: target.description, price: target.price, salePrice: target.salePrice,
      saleStart: target.saleStart, saleEnd: target.saleEnd, photoPreview: target.photoPreview,
      categoryName: categoryNameById.get(target.categoryId) ?? null,
      quantity: target.quantity, preOrder: target.preOrder, readyDate: target.readyDate,
      readyTimeStart: target.readyTimeStart, readyTimeEnd: target.readyTimeEnd,
      modifierGroupCount: target.modifierGroups.length,
    }, 0);
    // Replace the count-only option shells with the real groups so options render live.
    return { ...base, modifierGroups: editorGroupsToViews(target.modifierGroups) };
  }, [products, focusedId, categoryNameById]);

  return (
    <div>
      {showHeader && (
        <div style={{ marginBottom: '24px' }}>
          <h1 style={{ marginBottom: '8px' }}>Add products to your store</h1>
          <p className="text-small" style={{ color: 'var(--text-secondary)' }}>Build your product catalog and start selling</p>
        </div>
      )}

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 400px', gap: '32px' }}>
        {/* Left: forms */}
        <div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
            {products.map((product, index) => {
              const isSaved = !!saved[product.id];
              const isSaving = savingId === product.id;
              return (
                <div key={product.id} onFocusCapture={() => setFocusedId(product.id)}>
                <Card title={`Product ${index + 1}`}>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '16px', opacity: isSaved ? 0.65 : 1 }}>
                    {/* Photo */}
                    <div>
                      <label className="text-xs" style={{ color: 'var(--text-secondary)', display: 'block', marginBottom: '8px' }}>Product Photo (optional)</label>
                      <div style={{ position: 'relative' }}>
                        <label style={{ cursor: isSaved ? 'default' : 'pointer' }}>
                          <input type="file" accept={ALLOWED_IMAGE_ACCEPT} disabled={isSaved} onChange={(e) => selectPhoto(product.id, e)} style={{ display: 'none' }} />
                          <div style={{
                            height: '120px', borderRadius: 'var(--radius-field)', border: '2px dashed var(--border-strong)',
                            background: product.photoPreview ? 'transparent' : 'var(--bg-card-subtle)',
                            display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: '8px',
                            cursor: isSaved ? 'default' : 'pointer', overflow: 'hidden',
                          }}>
                            {product.photoPreview ? (
                              <img src={product.photoPreview} alt="Product" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                            ) : (
                              <>
                                <Upload size={24} style={{ color: 'var(--text-muted)' }} />
                                <span className="text-small" style={{ color: 'var(--text-muted)' }}>Click to upload</span>
                              </>
                            )}
                          </div>
                        </label>
                        {product.photoPreview && !isSaved && (
                          <button type="button" aria-label="Remove image" onClick={() => removePhoto(product.id)}
                            style={{ position: 'absolute', top: '8px', right: '8px', width: '24px', height: '24px', borderRadius: '50%', border: 'none', background: 'rgba(0,0,0,0.55)', color: 'white', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer' }}>
                            <X size={14} />
                          </button>
                        )}
                      </div>
                      <p className="text-xs" style={{ color: 'var(--text-muted)', marginTop: '4px' }}>{IMAGE_RULE_TEXT}</p>
                    </div>

                    <FieldInput label="Product Name" placeholder="Iced White" value={product.name} onChange={(v) => update(product.id, 'name', v)} maxLength={255} error={errors[product.id]?.name} />
                    <AutoTextarea label="Description" placeholder="250ml - Signature" value={product.description} onChange={(v) => update(product.id, 'description', v)} helperText="Brief description or variant info" maxLength={5000} ariaLabel="Description" writeMore editorTitle="Product description" />
                    <CategorySelect
                      storeId={storeId}
                      value={product.categoryId}
                      onChange={(v) => update(product.id, 'categoryId', v)}
                    />

                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px' }}>
                      <MoneyField label="Price" currency={currency} value={product.price} onChange={(v) => patch(product.id, { price: v })} min={limits.min} max={limits.max} error={errors[product.id]?.price} />
                      <FieldInput label="Stock Quantity" placeholder="0" type="number" min={0} step={1} value={product.quantity} onChange={(v) => update(product.id, 'quantity', v)} helperText="Available inventory" error={errors[product.id]?.quantity} />
                    </div>

                    {!isSaved && !product.preOrder && product.name.trim() !== '' &&
                      (product.quantity.trim() === '' || Number(product.quantity) === 0) && (
                      <p className="text-small" style={{ color: '#92400E', marginTop: '-6px' }}>
                        This item will show as Out of Stock until you add inventory.
                      </p>
                    )}

                    {/* Sale price (optional): a temporary reduced price shown automatically.
                        Sits right after the base price so pricing fields stay grouped. */}
                    <div style={{ borderTop: '1px solid var(--border-subtle)', paddingTop: '12px' }}>
                      <MoneyField label="Sale price (optional)" currency={currency} value={product.salePrice} onChange={(v) => patch(product.id, { salePrice: v })} min={limits.min} max={limits.max} error={errors[product.id]?.salePrice} helperText="Shown automatically to customers during the sale window. Leave blank for no sale." />
                      {product.salePrice != null && (
                        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px', marginTop: '10px' }}>
                          <div>
                            <label className="text-xs" style={{ color: 'var(--text-secondary)', display: 'block', marginBottom: '6px' }}>Sale starts</label>
                            <DatePicker value={product.saleStart} onChange={(v) => update(product.id, 'saleStart', v)} placeholder="Now" ariaLabel="Sale start date" />
                          </div>
                          <div>
                            <label className="text-xs" style={{ color: 'var(--text-secondary)', display: 'block', marginBottom: '6px' }}>Sale ends</label>
                            <DatePicker value={product.saleEnd} onChange={(v) => update(product.id, 'saleEnd', v)} min={new Date().toLocaleDateString('en-CA')} placeholder="No end" ariaLabel="Sale end date" />
                          </div>
                        </div>
                      )}
                    </div>

                    <FieldInput label="SKU" placeholder="e.g. ICW-001" value={product.sku} onChange={(v) => update(product.id, 'sku', v)} helperText="Optional stock-keeping unit" maxLength={255} />

                    {/* Pre-order */}
                    <div style={{ borderTop: '1px solid var(--border-subtle)', paddingTop: '12px' }}>
                      <ToggleSwitch
                        checked={product.preOrder}
                        disabled={isSaved}
                        onChange={(c) => update(product.id, 'preOrder', c)}
                        label="Pre-order"
                        description="Sell before it's in stock, with a ready date."
                      />
                      {product.preOrder && (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '14px', marginTop: '14px' }}>
                          <PreorderScheduleFields
                            date={product.readyDate} onDateChange={(v) => update(product.id, 'readyDate', v)}
                            timeStart={product.readyTimeStart} onTimeStartChange={(v) => update(product.id, 'readyTimeStart', v)}
                            timeEnd={product.readyTimeEnd} onTimeEndChange={(v) => update(product.id, 'readyTimeEnd', v)}
                          />
                          <FieldInput label="Pre-order note" placeholder="e.g. Ships early September" value={product.note} onChange={(v) => update(product.id, 'note', v)} helperText="A short line shown with the pre-order badge." />
                        </div>
                      )}
                    </div>

                    {/* Add-ons / modifiers */}
                    <ModifierGroupsEditor
                      groups={product.modifierGroups}
                      onChange={(g) => patch(product.id, { modifierGroups: g })}
                      currency={currency}
                      disabled={isSaved}
                    />

                    {formError[product.id] && <p className="text-small" style={{ color: 'var(--error-color)' }}>{formError[product.id]}</p>}

                    <div style={{ display: 'flex', gap: '8px', marginTop: '8px' }}>
                      <Button variant="primary" onClick={() => saveProduct(product)} fullWidth disabled={isSaved || isSaving}>
                        {isSaved ? (<span style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}><Check size={16} /> Added</span>) : isSaving ? 'Adding…' : 'Add Product'}
                      </Button>
                      {products.length > 1 && !isSaved && (
                        <Button variant="ghost" onClick={() => removeProduct(product.id)}><X size={16} /></Button>
                      )}
                    </div>
                  </div>
                </Card>
                </div>
              );
            })}

            <Button variant="secondary" onClick={addProduct} fullWidth>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', justifyContent: 'center' }}>
                <Plus size={16} /> Add Another Product
              </div>
            </Button>

            {onFinish ? (
              <Button fullWidth onClick={() => { clearDraft(); onFinish(); }}>
                Finish setup → Go to dashboard ({savedList.length} {savedList.length === 1 ? 'product' : 'products'})
              </Button>
            ) : (
              savedList.length > 0 && (
                <Button fullWidth onClick={() => { clearDraft(); onNavigate?.('products-all'); }}>
                  Done
                </Button>
              )
            )}
          </div>
        </div>

        {/* Right: live preview of the REAL product page (the storefront product view,
            without the shop logo header), driven by the current values. */}
        <div style={{ position: 'sticky', top: '24px', alignSelf: 'start' }}>
          <div style={{ marginBottom: 12, textAlign: 'center' }}>
            <h3 className="text-small" style={{ color: 'var(--text-secondary)' }}>Live preview</h3>
          </div>
          <div
            data-testid="product-page-preview"
            style={{
              ...(storefrontTheme(storeColor) as React.CSSProperties),
              width: 320, maxWidth: '100%', height: 620, margin: '0 auto',
              borderRadius: 28, overflow: 'hidden', border: '1px solid var(--border-strong)',
              background: 'white', display: 'flex', flexDirection: 'column',
            }}
          >
            <div style={{ flex: 1, minHeight: 0, overflowY: 'auto', background: 'white' }}>
              {previewProduct && <ProductDetailView preview product={previewProduct} currency={currency} />}
            </div>
          </div>
        </div>
      </div>

      <style>{`
        @media (max-width: 1024px) {
          div[style*="grid-template-columns: 1fr 400px"] { grid-template-columns: minmax(0, 1fr) !important; }
          div[style*="position: sticky"] { position: static !important; }
        }
      `}</style>
    </div>
  );
}
