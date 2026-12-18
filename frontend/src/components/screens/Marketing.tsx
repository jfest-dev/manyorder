import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Plus, Tag, X, Edit2, Trash2, TrendingUp, Award, Search } from 'lucide-react';
import { useMediaQuery } from '../../hooks/useMediaQuery';
import { StatCard } from '../StatCard';
import { Table, type TableColumn } from '../Table';
import { Button } from '../Button';
import { FieldInput } from '../Field';
import { MoneyField } from '../MoneyField';
import { DatePicker } from '../DatePicker';
import { Checkbox } from '../Checkbox';
import { ToggleSwitch } from '../ToggleSwitch';
import { useConfirm, useConfirmReason } from '../ConfirmDialog';
import { Toast } from '../Toast';
import { discountsApi, adminApi, DiscountResponse, DiscountType, DiscountPayload, ApiError, productsApi, ProductResponse } from '../../lib/api';
import { formatMoney } from '../../lib/currency';
import { TypedDeleteConfirm } from '../TypedDeleteConfirm';

interface MarketingProps {
  storeId: number;
  /** Store currency, so a fixed-amount discount formats correctly. */
  currency?: string;
  /** When set, read THIS merchant's discounts via the /admin API (Platform Admin drill-down). */
  adminMerchantId?: number;
  /** View-only: hide New Discount, Edit, Delete and reordering. The admin console
   *  switches this on; the merchant screen never does, so it stays fully editable. */
  readOnly?: boolean;
}

// Every discount is in exactly one state, and every row shows its tag. The backend has
// only active and isPublic, so a code that is switched off is simply "off" (there is no
// separate draft idea). Active, Scheduled and Expired are the states of an active code.
type Status = 'active' | 'scheduled' | 'expired' | 'off';

function statusOf(d: DiscountResponse): Status {
  if (!d.active) return 'off';
  const now = Date.now();
  if (d.endsAt && new Date(d.endsAt).getTime() < now) return 'expired';
  if (d.startsAt && new Date(d.startsAt).getTime() > now) return 'scheduled';
  return 'active';
}
// Active uses the stat card green (text on a soft green tint), Expired is danger, Scheduled is
// info, Off uses the neutral grey tag (grey text on soft grey with a line).
const STATUS_META: Record<Status, { label: string; bg: string; fg: string; border: string }> = {
  active: { label: 'Active', bg: '#10B98120', fg: '#10B981', border: '#10B98120' },
  scheduled: { label: 'Scheduled', bg: '#EFF6FF', fg: '#1D4ED8', border: '#EFF6FF' },
  expired: { label: 'Expired', bg: '#FEE2E2', fg: '#B91C1C', border: '#FEE2E2' },
  off: { label: 'Off', bg: 'var(--bg-card-subtle)', fg: 'var(--text-secondary)', border: 'var(--border-subtle)' },
};

/** Day and short month, no year, for the compact date line in a row (for example "31 Dec"). */
function fmtShort(iso: string | null): string {
  return iso ? new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short' }) : '';
}

// The form groups the saved fields into four plain-language choices. These map
// back to the unchanged API fields on submit (see submit()), and are derived
// from an existing discount on edit (see openEdit()):
//   scope       -> type (FREE_DELIVERY) + appliesToDelivery + productIds scope
//   valueType   -> type (PERCENTAGE | FIXED) when the scope carries a value
//   visibility  -> active + isPublic
type Scope = 'ORDER' | 'PRODUCTS' | 'DELIVERY' | 'FREE_DELIVERY';
type ValueType = 'PERCENTAGE' | 'FIXED';
type Visibility = 'OFF' | 'CODE_ONLY' | 'PUBLIC';

interface FormState {
  name: string;
  code: string;
  /** How the amount is expressed. Ignored when scope is FREE_DELIVERY. */
  valueType: ValueType;
  value: string;
  usageLimit: string;
  minSpend: string;
  startDate: string;
  endDate: string;
  firstOrderOnly: boolean;
  canStackWithSale: boolean;
  /** What the discount applies to (the single "What it discounts" picker). */
  scope: Scope;
  /** Off (inactive), active but code-only, or active and shown on storefront. */
  visibility: Visibility;
  productIds: number[];
}
const BLANK: FormState = {
  // A new discount defaults to active and shown on storefront. Editing derives the
  // saved value (see openEdit), so this only affects freshly created discounts.
  name: '', code: '', valueType: 'PERCENTAGE', value: '', usageLimit: '', minSpend: '', startDate: '', endDate: '',
  firstOrderOnly: false, canStackWithSale: false, scope: 'ORDER', visibility: 'PUBLIC', productIds: [],
};

export function Marketing({ storeId, currency = 'sgd', adminMerchantId, readOnly = false }: MarketingProps) {
  const confirm = useConfirm();
  const confirmReason = useConfirmReason();
  const isAdmin = adminMerchantId != null;
  const api = useMemo(() => (isAdmin
    ? adminApi.discountsFor(adminMerchantId!)
    : {
        list: () => discountsApi.list(storeId),
        create: (p: DiscountPayload) => discountsApi.create(storeId, p),
        update: (id: number, p: Partial<DiscountPayload>) => discountsApi.update(storeId, id, p),
        delete: (id: number) => discountsApi.delete(storeId, id),
        reorder: (ids: number[]) => discountsApi.reorder(storeId, ids),
        activate: (id: number, _reason?: string, _email?: boolean) => discountsApi.update(storeId, id, { active: true }),
        deactivate: (id: number, _reason?: string) => discountsApi.update(storeId, id, { active: false }),
      }
  ), [isAdmin, adminMerchantId, storeId]);
  const loadProducts = useMemo(() => (isAdmin
    ? () => adminApi.productsFor(adminMerchantId!).list()
    : () => productsApi.list(storeId)
  ), [isAdmin, adminMerchantId, storeId]);
  const [deleteTarget, setDeleteTarget] = useState<DiscountResponse | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [discounts, setDiscounts] = useState<DiscountResponse[]>([]);
  const [products, setProducts] = useState<ProductResponse[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [form, setForm] = useState<FormState>(BLANK);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [productSearch, setProductSearch] = useState('');
  const isPhone = useMediaQuery('(max-width: 767px)');

  // Brief success confirmation after a save (the form otherwise just closes).
  const [notice, setNotice] = useState<string | null>(null);
  const noticeTimer = useRef<number | null>(null);
  const showNotice = (message: string) => {
    setNotice(message);
    if (noticeTimer.current) window.clearTimeout(noticeTimer.current);
    noticeTimer.current = window.setTimeout(() => setNotice(null), 2200);
  };
  useEffect(() => () => { if (noticeTimer.current) window.clearTimeout(noticeTimer.current); }, []);

  // Persist a drag-reordered list; optimistic, reverting on failure. This order
  // is also what customers see in the storefront offers.
  const handleReorder = async (reordered: DiscountResponse[]) => {
    const previous = discounts;
    setDiscounts(reordered);
    try {
      await api.reorder(reordered.map((d) => d.id));
    } catch (e) {
      setDiscounts(previous);
      setError(e instanceof ApiError ? e.message : 'Could not save the new order');
    }
  };

  const load = () => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    api
      .list()
      .then((res) => { if (!cancelled) setDiscounts(res); })
      .catch((e) => { if (!cancelled) setError(e instanceof ApiError ? e.message : 'Could not load discounts'); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  };
  useEffect(load, [storeId]);

  // Products power the "Applies to" multi-select. Loaded once per store; a
  // failure just leaves the picker empty (the discount stays store-wide).
  useEffect(() => {
    let cancelled = false;
    loadProducts()
      .then((res) => { if (!cancelled) setProducts(res); })
      .catch(() => { /* non-fatal: picker simply has no options */ });
    return () => { cancelled = true; };
  }, [storeId]);

  // Summary stats, all derived from the fetched list (no extra backend call).
  const activeCount = useMemo(() => discounts.filter((d) => statusOf(d) === 'active').length, [discounts]);
  const totalRedemptions = useMemo(() => discounts.reduce((s, d) => s + d.usedCount, 0), [discounts]);
  const mostUsed = useMemo(() => {
    if (discounts.length === 0) return null;
    const top = discounts.reduce((a, b) => (b.usedCount > a.usedCount ? b : a));
    return top.usedCount > 0 ? top : null; // no "most-used" until something's been redeemed
  }, [discounts]);

  const set = <K extends keyof FormState>(k: K, v: FormState[K]) => setForm((f) => ({ ...f, [k]: v }));
  const toggleProduct = (id: number) => setForm((f) => ({
    ...f,
    productIds: f.productIds.includes(id) ? f.productIds.filter((x) => x !== id) : [...f.productIds, id],
  }));

  // "What the customer gets" folds the value type and free delivery into one choice. It maps
  // to the unchanged fields: Percent off and Amount off set valueType and keep a real scope,
  // Free delivery sets scope to FREE_DELIVERY (which carries no value and no "applies to").
  type Benefit = 'PERCENT' | 'AMOUNT' | 'FREE';
  const benefit: Benefit = form.scope === 'FREE_DELIVERY' ? 'FREE' : form.valueType === 'PERCENTAGE' ? 'PERCENT' : 'AMOUNT';
  const setBenefit = (b: Benefit) => setForm((f) => {
    if (b === 'FREE') return { ...f, scope: 'FREE_DELIVERY' };
    // Leaving Free delivery restores a concrete "applies to" (defaulting to the whole order).
    const scope: Scope = f.scope === 'FREE_DELIVERY' ? 'ORDER' : f.scope;
    return { ...f, scope, valueType: b === 'PERCENT' ? 'PERCENTAGE' : 'FIXED' };
  });
  const setAppliesTo = (s: Exclude<Scope, 'FREE_DELIVERY'>) => set('scope', s);

  // Categories present among the store's products, in their storefront order,
  // for the "add a whole category at once" quick-select.
  const categories = useMemo(() => {
    const map = new Map<number, { id: number; name: string; order: number }>();
    for (const p of products) {
      if (p.categoryId != null && !map.has(p.categoryId)) {
        map.set(p.categoryId, { id: p.categoryId, name: p.categoryName ?? 'Category', order: p.categoryDisplayOrder ?? 0 });
      }
    }
    return [...map.values()].sort((a, b) => a.order - b.order || a.name.localeCompare(b.name));
  }, [products]);

  // The checklist, narrowed by the search box (matches product or category name).
  const filteredProducts = useMemo(() => {
    const q = productSearch.trim().toLowerCase();
    if (!q) return products;
    return products.filter((p) =>
      p.name.toLowerCase().includes(q) || (p.categoryName ?? '').toLowerCase().includes(q));
  }, [products, productSearch]);

  const productIdsInCategory = (catId: number) => products.filter((p) => p.categoryId === catId).map((p) => p.id);
  const categoryFullySelected = (catId: number) => {
    const ids = productIdsInCategory(catId);
    return ids.length > 0 && ids.every((id) => form.productIds.includes(id));
  };
  // Add (or, if already all-selected, remove) every product in a category. Still
  // stored as explicit product ids - the category is a shortcut, not a saved link.
  const toggleCategory = (catId: number) => setForm((f) => {
    const ids = productIdsInCategory(catId);
    const allSelected = ids.length > 0 && ids.every((id) => f.productIds.includes(id));
    const next = new Set(f.productIds);
    ids.forEach((id) => (allSelected ? next.delete(id) : next.add(id)));
    return { ...f, productIds: [...next] };
  });

  const openAdd = () => { setForm(BLANK); setEditingId(null); setFormError(null); setProductSearch(''); setFormOpen(true); };
  const openEdit = (d: DiscountResponse) => {
    const scope: Scope = d.type === 'FREE_DELIVERY' ? 'FREE_DELIVERY'
      : d.appliesToDelivery ? 'DELIVERY'
        : d.productIds.length > 0 ? 'PRODUCTS' : 'ORDER';
    const valueType: ValueType = d.type === 'FIXED' ? 'FIXED' : 'PERCENTAGE';
    const visibility: Visibility = !d.active ? 'OFF' : d.isPublic ? 'PUBLIC' : 'CODE_ONLY';
    setForm({
      name: d.name ?? '', code: d.code, valueType, value: String(d.value),
      usageLimit: d.usageLimit != null ? String(d.usageLimit) : '',
      minSpend: d.minSpend != null ? String(d.minSpend) : '',
      startDate: d.startsAt ? d.startsAt.slice(0, 10) : '',
      endDate: d.endsAt ? d.endsAt.slice(0, 10) : '',
      firstOrderOnly: d.firstOrderOnly,
      canStackWithSale: d.canStackWithSale,
      scope,
      visibility,
      productIds: d.productIds,
    });
    setEditingId(d.id);
    setFormError(null);
    setProductSearch('');
    setFormOpen(true);
  };

  const submit = async () => {
    setFormError(null);
    const freeDelivery = form.scope === 'FREE_DELIVERY';
    // Free delivery carries no percent/amount value; every other scope needs one.
    const value = freeDelivery ? 0 : Number(form.value);
    if (!form.code.trim()) { setFormError('Code is required.'); return; }
    if (!freeDelivery && (form.value.trim() === '' || Number.isNaN(value) || value <= 0)) { setFormError('Enter a value greater than 0.'); return; }
    if (!freeDelivery && form.valueType === 'PERCENTAGE' && value > 100) { setFormError('A percentage discount cannot exceed 100%.'); return; }
    const usageLimit = form.usageLimit.trim() === '' ? null : Number(form.usageLimit);
    if (usageLimit != null && (Number.isNaN(usageLimit) || usageLimit < 0)) { setFormError('Usage limit must be 0 or more.'); return; }
    const minSpend = form.minSpend.trim() === '' ? null : Number(form.minSpend);
    if (minSpend != null && (Number.isNaN(minSpend) || minSpend <= 0)) { setFormError('Minimum spend must be greater than 0, or left blank.'); return; }
    if (form.startDate && form.endDate && form.startDate > form.endDate) { setFormError('The start date must be before the end date.'); return; }
    if (form.scope === 'PRODUCTS' && form.productIds.length === 0) {
      setFormError('Select at least one product, or choose a different scope.'); return;
    }

    // Map the four-section choices back to the unchanged API fields.
    const type: DiscountType = freeDelivery ? 'FREE_DELIVERY' : form.valueType;
    const payload: DiscountPayload = {
      code: form.code.trim(),
      name: form.name.trim() || undefined,
      type,
      value,
      usageLimit,
      // On edit, a blank field clears the minimum (0); on create it's simply omitted.
      minSpend: minSpend ?? (editingId != null ? 0 : undefined),
      startsAt: form.startDate ? `${form.startDate}T00:00:00` : null,
      endsAt: form.endDate ? `${form.endDate}T23:59:59` : null,
      active: form.visibility !== 'OFF',
      firstOrderOnly: form.firstOrderOnly,
      canStackWithSale: form.canStackWithSale,
      // Shown in shop offers is public; Code only is active and not public. Off keeps the
      // code's current isPublic on edit (so switching it back on is public again), and a new
      // Off code is not public.
      isPublic: form.visibility === 'PUBLIC'
        ? true
        : form.visibility === 'CODE_ONLY'
          ? false
          : (editingId != null ? (discounts.find((x) => x.id === editingId)?.isPublic ?? false) : false),
      appliesToDelivery: form.scope === 'DELIVERY',
      // Products scope carries the picked ids; every other scope is store-wide ([]).
      productIds: form.scope === 'PRODUCTS' ? form.productIds : [],
    };
    const wasEdit = editingId != null;
    setSubmitting(true);
    try {
      if (wasEdit) await api.update(editingId!, payload);
      else await api.create(payload);
      setFormOpen(false);
      load();
      showNotice(wasEdit ? 'Discount updated.' : 'Discount created.');
    } catch (e: any) {
      setFormError(e instanceof ApiError ? e.message : 'Could not save discount');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async (d: DiscountResponse) => {
    // Admin deletes go through a typed-name confirm; merchants keep the light confirm.
    if (isAdmin) { setDeleteTarget(d); return; }
    const ok = await confirm({
      title: 'Delete discount',
      message: `Delete the discount code ${d.code}? This cannot be undone.`,
      confirmLabel: 'Delete',
      tone: 'danger',
    });
    if (!ok) return;
    await removeDiscount(d);
  };

  const removeDiscount = async (d: DiscountResponse): Promise<boolean> => {
    try {
      await api.delete(d.id);
      load();
      return true;
    } catch (e: any) {
      setError(e instanceof ApiError ? e.message : 'Could not delete discount');
      return false;
    }
  };

  const confirmTypedDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    const ok = await removeDiscount(deleteTarget);
    setDeleting(false);
    if (ok) setDeleteTarget(null);
  };

  // Admin read-only exception: switch a discount off/on (only the Active flag).
  const [togglingIds, setTogglingIds] = useState<Set<number>>(new Set());
  const toggleActive = async (d: DiscountResponse, next: boolean) => {
    // Admin: switching off requires a reason and always emails; switching on takes
    // an optional reason and emails by default (with an "Email the owner" checkbox).
    // A merchant switching off gets a plain confirm; switching on is immediate.
    let reason: string | undefined;
    let emailOwner = true;
    if (isAdmin) {
      const r = await confirmReason(next
        ? {
            title: 'Switch this discount on?',
            message: 'Customers can use it again.',
            confirmLabel: 'Switch on',
            reasonLabel: 'Reason',
            reasonOptional: true, emailOwnerDefault: true,
          }
        : {
            title: 'Switch off this discount?',
            message: 'Customers will no longer be able to use it. The owner will be emailed with your reason.',
            confirmLabel: 'Switch off', tone: 'danger',
            reasonLabel: 'Reason',
          });
      if (r == null) return;
      reason = r.reason;
      emailOwner = r.emailOwner;
    } else if (!next) {
      const ok = await confirm({
        title: 'Switch off this discount?',
        message: 'Customers will no longer be able to use it.',
        confirmLabel: 'Switch off',
        tone: 'danger',
      });
      if (!ok) return;
    }
    const previous = discounts;
    setDiscounts((ds) => ds.map((x) => (x.id === d.id ? { ...x, active: next } : x)));
    setTogglingIds((s) => new Set(s).add(d.id));
    try {
      const updated = next ? await api.activate(d.id, reason, emailOwner) : await api.deactivate(d.id, reason);
      setDiscounts((ds) => ds.map((x) => (x.id === updated.id ? updated : x)));
    } catch (e) {
      setDiscounts(previous); // revert so the switch never lies
      setError(e instanceof ApiError ? e.message : 'Could not change the discount.');
    } finally {
      setTogglingIds((s) => { const n = new Set(s); n.delete(d.id); return n; });
    }
  };

  // Merchant list switch: save straight away with the same update API the form uses,
  // sending only the active change so isPublic is left as it was (a public code switched
  // off and on again stays public). Optimistic, with a revert and an error on failure.
  const toggleActiveFromList = async (d: DiscountResponse, next: boolean) => {
    const previous = discounts;
    setDiscounts((ds) => ds.map((x) => (x.id === d.id ? { ...x, active: next } : x)));
    setTogglingIds((s) => new Set(s).add(d.id));
    try {
      const updated = await api.update(d.id, { active: next });
      setDiscounts((ds) => ds.map((x) => (x.id === updated.id ? updated : x)));
    } catch (e) {
      setDiscounts(previous); // put the switch back
      // A small toast, not the full-list error, so the list and the reverted switch stay visible.
      showNotice(e instanceof ApiError ? e.message : 'Could not change the discount.');
    } finally {
      setTogglingIds((s) => { const n = new Set(s); n.delete(d.id); return n; });
    }
  };

  // What the code does, for line 2 of a row: the benefit, then the scope in short words
  // (none for free delivery), then the minimum only when one is set. The code is never
  // repeated here.
  const effectText = (d: DiscountResponse) =>
    d.type === 'FREE_DELIVERY' ? 'Free delivery'
      : d.type === 'PERCENTAGE' ? `${d.value}% off`
        : `${formatMoney(d.value, currency)} off`;
  const scopeShort = (d: DiscountResponse): string | null => {
    if (d.type === 'FREE_DELIVERY') return null;
    if (d.productIds.length > 0) return 'selected products';
    if (d.appliesToDelivery) return 'delivery fee';
    return 'whole order';
  };

  const discountCell = (d: DiscountResponse) => {
    const status = statusOf(d);
    const tag = STATUS_META[status];
    // "Code only" is added when the code is running but not shown in shop offers.
    const codeOnly = status === 'active' && !d.isPublic ? 'Code only' : null;
    const line2 = [effectText(d), scopeShort(d), d.minSpend != null ? `min ${formatMoney(d.minSpend, currency)}` : null, codeOnly]
      .filter(Boolean).join(' · ');
    const used = d.usageLimit != null ? `Used ${d.usedCount} of ${d.usageLimit}` : `Used ${d.usedCount}`;
    const start = fmtShort(d.startsAt);
    const end = fmtShort(d.endsAt);
    const dates = start && end ? `${start} to ${end}` : end ? `Until ${end}` : start ? `From ${start}` : '';
    return (
      <div style={{ display: 'flex', gap: '16px', alignItems: 'baseline', justifyContent: 'space-between', flexWrap: 'wrap', minWidth: 0 }}>
        <div style={{ minWidth: 0 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
            <span style={{ fontWeight: 600 }}>{d.code}</span>
            {d.name && <span className="text-xs" style={{ color: 'var(--text-secondary)' }}>{d.name}</span>}
            <span className="text-tag" style={{ padding: '2px 8px', borderRadius: 'var(--radius-pill)', background: tag.bg, color: tag.fg, border: `1px solid ${tag.border}`, fontSize: '11px', fontWeight: 600 }}>{tag.label}</span>
          </div>
          <div className="text-xs" style={{ color: 'var(--text-secondary)', marginTop: '4px' }}>{line2}</div>
        </div>
        <div className="text-xs" style={{ color: 'var(--text-secondary)', textAlign: 'right', whiteSpace: 'nowrap', flexShrink: 0 }}>
          <div>{used}</div>
          {dates && <div style={{ marginTop: '2px' }}>{dates}</div>}
        </div>
      </div>
    );
  };

  const discountActions = (d: DiscountResponse) => (
    <div style={{ display: 'flex', gap: '8px', flexShrink: 0, alignItems: 'center', justifyContent: 'flex-end' }}>
      {readOnly && (
        <ToggleSwitch
          checked={d.active}
          disabled={togglingIds.has(d.id)}
          onChange={(next) => toggleActive(d, next)}
          label={d.active ? 'Active' : 'Off'}
        />
      )}
      {!readOnly && (
        <ToggleSwitch
          checked={d.active}
          disabled={togglingIds.has(d.id)}
          onChange={(next) => toggleActiveFromList(d, next)}
          label={d.active ? 'Active' : 'Off'}
          style={{ minHeight: '44px' }}
        />
      )}
      {!readOnly && <button onClick={() => openEdit(d)} aria-label={`Edit ${d.code}`} style={iconBtn}><Edit2 size={16} /></button>}
      {!readOnly && <button onClick={() => handleDelete(d)} aria-label={`Delete ${d.code}`} style={{ ...iconBtn, color: '#DC2626' }}><Trash2 size={16} /></button>}
    </div>
  );

  const columns: TableColumn<DiscountResponse>[] = [
    { key: 'discount', header: 'Discount', cell: discountCell },
    { key: 'actions', header: '', align: 'right', cell: discountActions },
  ];

  return (
    <div>
      {/* Header */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '12px', marginBottom: '24px', flexWrap: 'wrap' }}>
        <div>
          <h1 style={{ marginBottom: '8px' }}>Marketing</h1>
          <p className="text-small" style={{ color: 'var(--text-secondary)' }}>
            Discount codes customers enter at checkout
          </p>
        </div>
        {!readOnly && (
          <Button variant="primary" onClick={openAdd}>
            <Plus size={16} /> Add Discount
          </Button>
        )}
      </div>

      {/* Summary stats (same pattern as the Products screen). */}
      {!loading && !error && discounts.length > 0 && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '16px', marginBottom: '24px' }}>
          <StatCard icon={<Tag size={20} style={{ color: '#10B981' }} />} tint="#10B981" label="Active Discounts" value={String(activeCount)} />
          <StatCard icon={<TrendingUp size={20} style={{ color: '#3B82F6' }} />} tint="#3B82F6" label="Total Redemptions" value={String(totalRedemptions)} />
          <StatCard icon={<Award size={20} style={{ color: '#D97706' }} />} tint="#D97706" label="Most-Used Code" value={mostUsed ? mostUsed.code : 'None'} />
        </div>
      )}

      <Table
        columns={columns}
        rows={discounts}
        getKey={(d) => d.id}
        loading={loading}
        loadingText="Loading discounts…"
        error={error}
        empty="No discount codes yet. Create one for customers to use at checkout."
        reorderable={!readOnly}
        onReorder={handleReorder}
        reorderNote={!readOnly ? 'Drag the grip to reorder. This is the order customers see your offers on the storefront.' : undefined}
        renderCard={(d, { handle }) => (
          <>
            <div style={{ display: 'flex', gap: '8px', alignItems: 'flex-start' }}>
              {handle && <div style={{ color: 'var(--text-muted)', marginTop: '8px' }}>{handle}</div>}
              <div style={{ flex: 1, minWidth: 0 }}>{discountCell(d)}</div>
            </div>
            <div style={{ marginTop: '12px' }}>{discountActions(d)}</div>
          </>
        )}
      />

      {/* Add / Edit modal */}
      {formOpen && (
        <div
          role="dialog"
          aria-modal="true"
          onClick={() => !submitting && setFormOpen(false)}
          style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.45)', zIndex: 1000, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '16px' }}
        >
          <div onClick={(e) => e.stopPropagation()} style={{ background: 'var(--bg-card)', borderRadius: 'var(--radius-medium)', border: '1px solid var(--border-strong)', boxShadow: 'var(--shadow-overlay)', width: '100%', maxWidth: '460px', maxHeight: '90vh', overflowY: 'auto', padding: '20px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
              <h3 style={{ fontSize: '16px', fontWeight: 600, margin: 0 }}>{editingId != null ? 'Edit discount' : 'New discount'}</h3>
              <button onClick={() => !submitting && setFormOpen(false)} aria-label="Close" style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--text-muted)', padding: 4 }}><X size={18} /></button>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>

              {/* Code and name. */}
              <div style={boxStyle(isPhone)}>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
                  <FieldInput label="Code" placeholder="WELCOME10" value={form.code} onChange={(v) => set('code', v)} maxLength={255} required />
                  <FieldInput label="Name" placeholder="Shown on the shop offer card" value={form.name} onChange={(v) => set('name', v)} maxLength={255} />
                </div>
              </div>

              {/* What the customer gets: one choice folding the value type and free delivery. */}
              <div style={boxStyle(isPhone)}>
                <SectionTitle>What the customer gets</SectionTitle>
                <div style={{ display: 'flex', gap: '8px' }}>
                  {([['PERCENT', 'Percent off'], ['AMOUNT', 'Amount off'], ['FREE', 'Free delivery']] as const).map(([val, label]) => (
                    <button key={val} type="button" onClick={() => setBenefit(val)} aria-pressed={benefit === val} style={segStyle(benefit === val)}>{label}</button>
                  ))}
                </div>
                {benefit !== 'FREE' && (
                  <div style={{ marginTop: '12px' }}>
                    {benefit === 'AMOUNT'
                      ? <MoneyField label="Amount off" currency={currency} value={form.value === '' ? null : Number(form.value)} onChange={(n) => set('value', n == null ? '' : String(n))} />
                      : <FieldInput label="Percent off" type="number" inputMode="numeric" placeholder="10" value={form.value} onChange={(v) => set('value', v)} />}
                  </div>
                )}
              </div>

              {/* Applies to (not for free delivery): one choice, the product picker only for Selected products. */}
              {benefit !== 'FREE' && (
              <div style={boxStyle(isPhone)}>
                <SectionTitle>Applies to</SectionTitle>
                <div style={{ display: 'flex', gap: '8px' }}>
                  {([['ORDER', 'Whole order'], ['PRODUCTS', 'Selected products'], ['DELIVERY', 'Delivery fee']] as const).map(([val, label]) => (
                    <button key={val} type="button" onClick={() => setAppliesTo(val)} aria-pressed={form.scope === val} style={segStyle(form.scope === val)}>{label}</button>
                  ))}
                </div>

                {form.scope === 'PRODUCTS' && (
                  products.length === 0 ? (
                    <div style={{ marginTop: '10px', border: '1px solid var(--border-subtle)', borderRadius: 'var(--radius-field)' }}>
                      <p className="text-small" style={{ color: 'var(--text-muted)', margin: 0, padding: '12px' }}>No products to choose from yet.</p>
                    </div>
                  ) : (
                    <div style={{ marginTop: '10px' }}>
                      {/* Search over the checklist. */}
                      <div style={{ position: 'relative', marginBottom: '8px' }}>
                        <Search size={15} style={{ position: 'absolute', left: '10px', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }} />
                        <input
                          value={productSearch}
                          onChange={(e) => setProductSearch(e.target.value)}
                          placeholder="Search products"
                          aria-label="Search products"
                          style={{ width: '100%', height: '36px', padding: '0 10px 0 30px', border: '1px solid var(--border-subtle)', borderRadius: 'var(--radius-field)', background: 'var(--bg-card)', fontSize: '13px', outline: 'none' }}
                        />
                      </div>

                      {/* Quick-select whole categories. */}
                      {categories.length > 0 && (
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', marginBottom: '8px' }}>
                          <span className="text-xs" style={{ color: 'var(--text-muted)', alignSelf: 'center' }}>Add a category:</span>
                          {categories.map((c) => {
                            const on = categoryFullySelected(c.id);
                            return (
                              <button
                                key={c.id}
                                type="button"
                                onClick={() => toggleCategory(c.id)}
                                style={{
                                  height: '28px', padding: '0 10px', borderRadius: '999px', cursor: 'pointer',
                                  fontSize: '12px', fontWeight: 600,
                                  border: `1px solid ${on ? 'var(--primary-solid)' : 'var(--border-subtle)'}`,
                                  background: on ? 'var(--primary-solid)' : 'var(--bg-card)',
                                  color: on ? 'var(--text-on-dark)' : 'var(--text-secondary)',
                                }}
                              >
                                {on ? '✓ ' : '+ '}{c.name}
                              </button>
                            );
                          })}
                        </div>
                      )}

                      <div style={{ border: '1px solid var(--border-subtle)', borderRadius: 'var(--radius-field)', maxHeight: '200px', overflowY: 'auto' }}>
                        {filteredProducts.length === 0 ? (
                          <p className="text-small" style={{ color: 'var(--text-muted)', margin: 0, padding: '12px' }}>No products match "{productSearch.trim()}".</p>
                        ) : (
                          filteredProducts.map((p) => (
                            <label key={p.id} style={{ display: 'flex', alignItems: 'center', gap: '10px', padding: '9px 12px', cursor: 'pointer', borderBottom: '1px solid var(--border-subtle)' }}>
                              <Checkbox checked={form.productIds.includes(p.id)} onChange={() => toggleProduct(p.id)} ariaLabel={`Include ${p.name}`} />
                              <span className="text-small" style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{p.name}</span>
                              <span className="text-xs" style={{ color: 'var(--text-muted)', flexShrink: 0 }}>{formatMoney(p.price, currency)}</span>
                            </label>
                          ))
                        )}
                      </div>
                    </div>
                  )
                )}
              </div>
              )}

              {/* Rules, all visible, one line each, placeholders in place of helper text. */}
              <div style={boxStyle(isPhone)}>
                <SectionTitle>Rules</SectionTitle>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
                  <MoneyField label="Minimum spend" currency={currency} placeholder="No minimum" value={form.minSpend === '' ? null : Number(form.minSpend)} onChange={(n) => set('minSpend', n == null ? '' : String(n))} />
                  <FieldInput label="Total uses" type="number" inputMode="numeric" placeholder="Unlimited" value={form.usageLimit} onChange={(v) => set('usageLimit', v)} />
                  <div style={{ display: 'grid', gridTemplateColumns: isPhone ? '1fr' : '1fr 1fr', gap: '12px' }}>
                    <div>
                      <label style={fieldLabelStyle}>Starts</label>
                      <DatePicker value={form.startDate} onChange={(v) => set('startDate', v)} placeholder="Now" ariaLabel="Start date" />
                    </div>
                    <div>
                      <label style={fieldLabelStyle}>Ends</label>
                      <DatePicker value={form.endDate} onChange={(v) => set('endDate', v)} min={new Date().toLocaleDateString('en-CA')} placeholder="No end" ariaLabel="End date" />
                    </div>
                  </div>
                  <ToggleSwitch checked={form.firstOrderOnly} onChange={(v) => set('firstOrderOnly', v)} label="First order only" />
                  <ToggleSwitch checked={form.canStackWithSale} onChange={(v) => set('canStackWithSale', v)} label="Include sale items" />
                </div>
              </div>

              {/* Who sees it: three option rows, each with a round radio dot and one grey line. */}
              <div style={boxStyle(isPhone)}>
                <SectionTitle>Who sees it</SectionTitle>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                  {([
                    ['PUBLIC', 'Shown in shop offers', 'Customers see it on your shop and can apply it in one tap.'],
                    ['CODE_ONLY', 'Code only', 'Works at checkout only when the customer types it.'],
                    ['OFF', 'Off', 'Saved, not usable until you switch it on'],
                  ] as const).map(([val, title, desc]) => {
                    const on = form.visibility === val;
                    return (
                      <button key={val} type="button" onClick={() => set('visibility', val)} aria-pressed={on} style={optionRowStyle(on)}>
                        <RadioDot on={on} />
                        <span style={{ minWidth: 0 }}>
                          <span style={{ display: 'block', fontWeight: 600, fontSize: '13px', color: 'var(--text-primary)' }}>{title}</span>
                          <span className="text-xs" style={{ display: 'block', color: 'var(--text-secondary)', marginTop: '2px' }}>{desc}</span>
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {formError && <p className="text-small" style={{ color: 'var(--error-color)', margin: 0 }}>{formError}</p>}
            </div>

            <div style={{ display: 'flex', gap: '8px', marginTop: '20px', ...(isPhone
              ? { paddingTop: '16px', borderTop: '1px solid var(--border-subtle)' }
              : { justifyContent: 'flex-end' }) }}>
              {isPhone ? (
                <>
                  <Button variant="primary" onClick={submit} disabled={submitting} fullWidth>{submitting ? 'Saving…' : editingId != null ? 'Save changes' : 'Create discount'}</Button>
                  <Button variant="ghost" onClick={() => setFormOpen(false)} disabled={submitting}>Cancel</Button>
                </>
              ) : (
                <>
                  <Button variant="ghost" onClick={() => setFormOpen(false)} disabled={submitting}>Cancel</Button>
                  <Button variant="primary" onClick={submit} disabled={submitting}>{submitting ? 'Saving…' : editingId != null ? 'Save changes' : 'Create discount'}</Button>
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {notice && <Toast message={notice} />}

      {deleteTarget && (
        <TypedDeleteConfirm
          title="Delete discount"
          message={`Permanently delete the discount code ${deleteTarget.code}? This cannot be undone.`}
          confirmText={deleteTarget.code}
          busy={deleting}
          onConfirm={confirmTypedDelete}
          onCancel={() => setDeleteTarget(null)}
        />
      )}
    </div>
  );
}

const iconBtn: React.CSSProperties = {
  width: '34px', height: '34px', display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
  border: '1px solid var(--border-subtle)', borderRadius: 'var(--radius-field)', background: 'var(--bg-card)',
  color: 'var(--text-secondary)', cursor: 'pointer',
};

// ---- Discount form layout ----

const fieldLabelStyle: React.CSSProperties = {
  color: 'var(--text-secondary)', display: 'block', marginBottom: '6px', fontSize: '12px',
};

/** A bordered section box, using the card tokens (1px line, radius 12, 16 on phones, 20 on desktop). */
function boxStyle(phone: boolean): React.CSSProperties {
  return {
    border: '1px solid var(--border-subtle)', borderRadius: 'var(--card-radius)',
    padding: phone ? '16px' : '20px', background: 'var(--bg-card)',
  };
}

/** Uppercase heading for a form section. */
function SectionTitle({ children }: { children: ReactNode }) {
  return (
    <p className="text-xs" style={{ fontWeight: 700, letterSpacing: '0.03em', textTransform: 'uppercase', color: 'var(--text-muted)', margin: '0 0 12px' }}>
      {children}
    </p>
  );
}

/** One of a row of equal-width choice buttons (benefit, scope). 44 tall so a two-word label can
 *  wrap to two lines; selected is a black fill with white text, the rest white with a 1px line. */
function segStyle(active: boolean): React.CSSProperties {
  return {
    flex: 1, minHeight: '44px', padding: '6px 10px', borderRadius: 'var(--radius-field)', cursor: 'pointer',
    fontSize: '13px', fontWeight: 600, lineHeight: 1.2, textAlign: 'center', whiteSpace: 'normal',
    display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
    border: `1px solid ${active ? 'var(--primary-solid)' : 'var(--border-subtle)'}`,
    background: active ? 'var(--primary-solid)' : 'var(--bg-card)',
    color: active ? 'var(--text-on-dark)' : 'var(--text-secondary)',
  };
}

/** A "Who sees it" option row: full width, at least 44 tall, radius 8. Selected gets a 2px black
 *  line with 1px less padding so the row does not shift; the rest a 1px subtle line. */
function optionRowStyle(active: boolean): React.CSSProperties {
  return {
    display: 'flex', alignItems: 'center', gap: '12px', width: '100%', textAlign: 'left', cursor: 'pointer',
    minHeight: '44px', borderRadius: 'var(--radius-field)', background: 'var(--bg-card)',
    border: active ? '2px solid var(--primary-solid)' : '1px solid var(--border-subtle)',
    padding: active ? '7px 11px' : '8px 12px',
  };
}

/** The round radio dot shown at the start of a "Who sees it" row. */
function RadioDot({ on }: { on: boolean }) {
  return (
    <span aria-hidden="true" style={{
      flexShrink: 0, width: '18px', height: '18px', borderRadius: 'var(--radius-pill)',
      border: `1px solid ${on ? 'var(--primary-solid)' : 'var(--border-strong)'}`,
      display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
    }}>
      {on && <span style={{ width: '8px', height: '8px', borderRadius: 'var(--radius-pill)', background: 'var(--primary-solid)' }} />}
    </span>
  );
}
