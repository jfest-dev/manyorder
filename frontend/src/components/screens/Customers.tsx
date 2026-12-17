import { useEffect, useMemo, useRef, useState } from 'react';
import { Download, Plus, X, Filter, Trash2, Pencil } from 'lucide-react';
import { SearchField } from '../SearchField';
import { Table, type TableColumn } from '../Table';
import { Button } from '../Button';
import { FieldInput } from '../Field';
import { Select } from '../Select';
import { Toast } from '../Toast';
import { useConfirm } from '../ConfirmDialog';
import { WhatsAppIcon } from '../icons/WhatsAppIcon';
import { customersApi, adminApi, CustomerResponse, type CustomerTag, ApiError } from '../../lib/api';
import { formatMoney } from '../../lib/currency';
import { TagChip, TAG_COLOR_KEYS, tagColor, DEFAULT_TAG_COLOR } from '../TagChip';
import { TagFilterDropdown } from '../TagFilterDropdown';
import { RemovableChip } from '../RemovableChip';
import { tagTally, matchesAnyTag, tagKey } from '../../lib/tags';
import { TypedDeleteConfirm } from '../TypedDeleteConfirm';

interface CustomersProps {
  storeId: number;
  currency: string;
  /** When set, the screen reads THIS merchant's customers via the /admin API
   *  (Platform Admin drill-down). */
  adminMerchantId?: number;
  /** View-only: hide Add, Edit and Delete. The admin console switches this on;
   *  the merchant screen never passes it, so it stays fully editable. */
  readOnly?: boolean;
}

// A customer counts as "active" if they've ordered within this window.
const ACTIVE_WINDOW_DAYS = 90;

// How many customers to show per page in the list.
const PAGE_SIZE = 20;

function isActive(c: CustomerResponse): boolean {
  if (!c.lastOrderAt) return false;
  return Date.now() - new Date(c.lastOrderAt).getTime() <= ACTIVE_WINDOW_DAYS * 86400000;
}

function fmtDate(iso: string | null): string {
  if (!iso) return '-';
  return new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
}

function StatusTag({ active }: { active: boolean }) {
  const color = active ? '#10B981' : '#6B7280';
  return (
    <span className="text-tag" style={{
      padding: '4px 8px', borderRadius: 'var(--radius-pill)', background: `${color}20`, color,
      fontSize: '12px', fontWeight: 500, whiteSpace: 'nowrap',
    }}>
      {active ? 'Active' : 'Inactive'}
    </span>
  );
}

/** Read-only tag chips shown under a customer's name in the list. */
function TagChips({ tags }: { tags: CustomerTag[] }) {
  if (!tags || tags.length === 0) return null;
  return (
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px', marginTop: '4px' }}>
      {tags.map((t) => <TagChip key={t.name} tag={t} />)}
    </div>
  );
}

/** Controlled tag editor shared by the Add and Edit customer modals. New tags take
 *  the currently armed palette color, defaulting to gray. */
function CustomerTagEditor({ tags, onChange }: { tags: CustomerTag[]; onChange: (tags: CustomerTag[]) => void }) {
  const [tagInput, setTagInput] = useState('');
  const [armedColor, setArmedColor] = useState(DEFAULT_TAG_COLOR);
  const [colorPickerFor, setColorPickerFor] = useState<string | null>(null);

  // Add the typed tag (trimmed, deduped case-insensitively) in the armed color.
  const commitTag = () => {
    const name = tagInput.trim();
    if (!name) return;
    if (!tags.some((x) => x.name.toLowerCase() === name.toLowerCase())) {
      onChange([...tags, { name, color: armedColor }]);
    }
    setTagInput('');
  };
  const removeTag = (name: string) => onChange(tags.filter((x) => x.name !== name));
  const setTagColor = (name: string, color: string) => {
    onChange(tags.map((x) => (x.name === name ? { ...x, color } : x)));
    setColorPickerFor(null);
  };

  return (
    <div>
      <label className="text-xs" style={{ color: 'var(--text-secondary)', display: 'block', marginBottom: '6px', fontWeight: 500 }}>Tags</label>
      {tags.length > 0 && (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', marginBottom: '8px' }}>
          {tags.map((t) => {
            const c = tagColor(t.color);
            return (
              <span key={t.name} style={{
                position: 'relative', display: 'inline-flex', alignItems: 'center',
                borderRadius: '999px', background: c.bg, color: c.text, border: `1px solid ${c.border}`,
                fontSize: '12px', fontWeight: 600,
              }}>
                <button type="button" onClick={() => setColorPickerFor((cur) => (cur === t.name ? null : t.name))} aria-label={`Change color of ${t.name}`}
                  style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'inherit', font: 'inherit', padding: '3px 4px 3px 9px' }}>
                  {t.name}
                </button>
                <button type="button" onClick={() => removeTag(t.name)} aria-label={`Remove ${t.name}`}
                  style={{ background: 'none', border: 'none', cursor: 'pointer', color: c.text, padding: '3px 8px 3px 2px', display: 'inline-flex', alignItems: 'center', opacity: 0.7 }}>
                  <X size={13} />
                </button>
                {colorPickerFor === t.name && (
                  <div style={{ position: 'absolute', top: 'calc(100% + 4px)', left: 0, zIndex: 10, display: 'flex', gap: '6px', padding: '8px', background: 'var(--bg-card)', border: '1px solid var(--border-strong)', borderRadius: 'var(--radius-medium)', boxShadow: 'var(--shadow-overlay)' }}>
                    {TAG_COLOR_KEYS.map((key) => (
                      <button key={key} type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => setTagColor(t.name, key)} aria-label={key}
                        style={{ width: 18, height: 18, borderRadius: '50%', background: tagColor(key).dot, cursor: 'pointer', padding: 0, border: t.color === key ? '2px solid var(--text-primary)' : '1px solid rgba(0,0,0,0.15)' }} />
                    ))}
                  </div>
                )}
              </span>
            );
          })}
        </div>
      )}
      <div style={{ display: 'flex', alignItems: 'center', gap: '6px', marginBottom: '8px' }}>
        {TAG_COLOR_KEYS.map((key) => (
          <button key={key} type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => setArmedColor(key)} aria-label={`Use ${key} for the next tag`} aria-pressed={armedColor === key}
            style={{ width: 20, height: 20, borderRadius: '50%', background: tagColor(key).dot, cursor: 'pointer', padding: 0, border: armedColor === key ? '2px solid var(--text-primary)' : '1px solid rgba(0,0,0,0.15)' }} />
        ))}
      </div>
      <div style={{ display: 'flex', gap: '8px' }}>
        <input
          value={tagInput}
          onChange={(e) => setTagInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ',') { e.preventDefault(); commitTag(); }
            else if (e.key === 'Backspace' && tagInput === '' && tags.length > 0) { removeTag(tags[tags.length - 1].name); }
          }}
          onBlur={commitTag}
          maxLength={30}
          placeholder="Add a tag"
          style={{
            flex: 1, minWidth: 0, height: 40, padding: '0 12px', boxSizing: 'border-box',
            border: '1px solid var(--border-strong)', borderRadius: 'var(--radius-field)',
            background: 'var(--bg-card)', color: 'var(--text-primary)', fontSize: 13, fontFamily: 'inherit',
          }}
        />
        <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={commitTag} disabled={!tagInput.trim()} aria-label="Add tag"
          style={{ width: 40, height: 40, flexShrink: 0, borderRadius: 'var(--radius-field)', border: '1px solid var(--border-strong)', background: 'var(--bg-card)', cursor: tagInput.trim() ? 'pointer' : 'not-allowed', color: tagInput.trim() ? 'var(--text-primary)' : 'var(--text-muted)', display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}>
          <Plus size={18} />
        </button>
      </div>
    </div>
  );
}

export function Customers({ storeId, currency, adminMerchantId, readOnly = false }: CustomersProps) {
  const confirm = useConfirm();
  const isAdmin = adminMerchantId != null;
  // Same method shapes whether scoped to the owner's store or an admin's target
  // merchant, so the rest of the screen is identical for both.
  const api = useMemo(() => (isAdmin
    ? adminApi.customersFor(adminMerchantId!)
    : {
        list: () => customersApi.list(storeId),
        create: (p: { fullName: string; phoneNumber: string; email?: string; tags?: CustomerTag[] }) => customersApi.create(storeId, p),
        update: (id: number, p: { fullName: string; phoneNumber: string; email?: string; tags?: CustomerTag[] }) => customersApi.update(storeId, id, p),
        delete: (id: number) => customersApi.delete(storeId, id),
      }
  ), [isAdmin, adminMerchantId, storeId]);

  const [customers, setCustomers] = useState<CustomerResponse[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<CustomerResponse | null>(null);
  const [deleting, setDeleting] = useState(false);

  const [notice, setNotice] = useState<string | null>(null);
  const noticeTimer = useRef<number | null>(null);
  const showNotice = (message: string) => {
    setNotice(message);
    if (noticeTimer.current) window.clearTimeout(noticeTimer.current);
    noticeTimer.current = window.setTimeout(() => setNotice(null), 2200);
  };
  useEffect(() => () => { if (noticeTimer.current) window.clearTimeout(noticeTimer.current); }, []);

  const [searchQuery, setSearchQuery] = useState('');
  const [showFilters, setShowFilters] = useState(false);
  const [filterStatus, setFilterStatus] = useState('all');
  const [filterOrders, setFilterOrders] = useState('all');
  // Selected tag filters, by lower-cased tag key, matching ANY ticked tag. Kept in component
  // state like the other Customers filters (status, orders, search), which are not URL backed.
  const [tagFilter, setTagFilter] = useState<string[]>([]);
  const toggleTag = (key: string) =>
    setTagFilter((cur) => (cur.includes(key) ? cur.filter((k) => k !== key) : [...cur, key]));
  const [page, setPage] = useState(1);

  const [showAddForm, setShowAddForm] = useState(false);
  const [newCustomer, setNewCustomer] = useState({ fullName: '', phoneNumber: '', email: '', tags: [] as CustomerTag[] });
  const [adding, setAdding] = useState(false);
  const [addError, setAddError] = useState<string | null>(null);

  // Editing an existing customer (null = closed). Same fields as Add, pre-filled.
  const [editingId, setEditingId] = useState<number | null>(null);
  const [editForm, setEditForm] = useState({ fullName: '', phoneNumber: '', email: '', tags: [] as CustomerTag[] });
  const [savingEdit, setSavingEdit] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);

  const load = () => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    api
      .list()
      .then((res) => { if (!cancelled) setCustomers(res); })
      .catch((e) => { if (!cancelled) setError(e instanceof ApiError ? e.message : 'Could not load customers'); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  };
  useEffect(load, [storeId]);

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return customers.filter((c) => {
      const matchesSearch = q === '' ||
        [c.fullName, c.email, c.phoneNumber ?? ''].some((f) => f.toLowerCase().includes(q));
      const matchesStatus =
        filterStatus === 'all' ||
        (filterStatus === 'active' && isActive(c)) ||
        (filterStatus === 'inactive' && !isActive(c));
      const n = c.ordersCount;
      const matchesOrders =
        filterOrders === 'all' ||
        (filterOrders === '10+' && n >= 10) ||
        (filterOrders === '5-9' && n >= 5 && n < 10) ||
        (filterOrders === '1-4' && n >= 1 && n < 5);
      const matchesTags = matchesAnyTag(c.tags, tagFilter);
      return matchesSearch && matchesStatus && matchesOrders && matchesTags;
    });
  }, [customers, searchQuery, filterStatus, filterOrders, tagFilter]);

  // Tag options for the filter dropdown, tallied over the whole loaded set (not the current
  // page), so each count is the real number of customers who carry that tag.
  const tagOptions = useMemo(() => tagTally(customers.map((c) => c.tags)), [customers]);

  // Client-side pagination over the filtered set. Reset to page 1 whenever the
  // search or filters change, and clamp so a shrinking list (e.g. after a
  // delete on the last page) never strands us on an empty page.
  useEffect(() => { setPage(1); }, [searchQuery, filterStatus, filterOrders, tagFilter]);
  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const currentPage = Math.min(page, totalPages);
  const pageItems = useMemo(
    () => filtered.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE),
    [filtered, currentPage],
  );

  const handleExport = () => {
    const headers = ['Name', 'Email', 'Phone', 'Orders', 'Total Spent', 'Status', 'First Order', 'Joined'];
    const rows = customers.map((c) => [
      c.fullName, c.email, c.phoneNumber ?? '', c.ordersCount, c.totalSpent,
      isActive(c) ? 'Active' : 'Inactive', fmtDate(c.firstOrderAt), fmtDate(c.createdAt),
    ]);
    const csv = [headers, ...rows]
      .map((r) => r.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(','))
      .join('\n');
    const url = window.URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = `customers-${new Date().toISOString().split('T')[0]}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    window.URL.revokeObjectURL(url);
  };

  const handleAddCustomer = async () => {
    setAddError(null);
    if (!newCustomer.fullName.trim()) { setAddError('Name is required.'); return; }
    if (!newCustomer.phoneNumber.trim()) { setAddError('Phone number is required.'); return; }
    setAdding(true);
    try {
      await api.create({
        fullName: newCustomer.fullName.trim(),
        phoneNumber: newCustomer.phoneNumber.trim(),
        email: newCustomer.email.trim() || undefined,
        tags: newCustomer.tags,
      });
      setShowAddForm(false);
      setNewCustomer({ fullName: '', phoneNumber: '', email: '', tags: [] });
      load();
    } catch (e: any) {
      setAddError(e instanceof ApiError ? e.message : 'Could not add customer');
    } finally {
      setAdding(false);
    }
  };

  const openEdit = (c: CustomerResponse) => {
    setEditError(null);
    setEditingId(c.id);
    setEditForm({ fullName: c.fullName, phoneNumber: c.phoneNumber ?? '', email: c.email ?? '', tags: c.tags ?? [] });
  };

  const handleUpdateCustomer = async () => {
    if (editingId == null) return;
    setEditError(null);
    if (!editForm.fullName.trim()) { setEditError('Name is required.'); return; }
    if (!editForm.phoneNumber.trim()) { setEditError('Phone number is required.'); return; }
    setSavingEdit(true);
    try {
      const updated = await api.update(editingId, {
        fullName: editForm.fullName.trim(),
        phoneNumber: editForm.phoneNumber.trim(),
        email: editForm.email.trim() || undefined,
        tags: editForm.tags,
      });
      setCustomers((prev) => prev.map((x) => (x.id === updated.id ? updated : x)));
      setEditingId(null);
      showNotice('Customer updated.');
    } catch (e) {
      setEditError(e instanceof ApiError ? e.message : 'Could not update customer');
    } finally {
      setSavingEdit(false);
    }
  };

  const removeCustomer = async (c: CustomerResponse): Promise<boolean> => {
    try {
      await api.delete(c.id);
      setCustomers((prev) => prev.filter((x) => x.id !== c.id));
      showNotice('Customer deleted.');
      return true;
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Could not delete customer');
      return false;
    }
  };

  const handleDelete = async (c: CustomerResponse) => {
    // Admin deletes go through a high-friction typed-name confirm; a merchant
    // deleting their own customer keeps the lighter confirm dialog.
    if (isAdmin) { setDeleteTarget(c); return; }
    const ok = await confirm({
      title: 'Delete customer',
      message: `Permanently delete ${c.fullName} and their personal details? This cannot be undone. Past orders are kept, with the name and contact recorded at the time of each order.`,
      confirmLabel: 'Delete',
      tone: 'danger',
    });
    if (!ok) return;
    await removeCustomer(c);
  };

  const confirmTypedDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    const ok = await removeCustomer(deleteTarget);
    setDeleting(false);
    if (ok) setDeleteTarget(null);
  };

  const waLink = (phone: string | null) => `https://wa.me/${(phone ?? '').replace(/\D/g, '')}`;

  const rowActions = (c: CustomerResponse) => (
    <div style={{ display: 'inline-flex', alignItems: 'center', gap: '16px' }}>
      {c.phoneNumber && (
        <a href={waLink(c.phoneNumber)} target="_blank" rel="noopener noreferrer" aria-label={`Message ${c.fullName} on WhatsApp`}
          style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', color: 'var(--text-secondary)', textDecoration: 'none', fontSize: '12px', fontWeight: 600 }}>
          <WhatsAppIcon size={16} color="#6B7280" /> Message
        </a>
      )}
      {!readOnly && (
        <>
          <button onClick={() => openEdit(c)} aria-label={`Edit ${c.fullName}`} title="Edit customer"
            style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--text-muted)', padding: 4, display: 'inline-flex' }}>
            <Pencil size={16} />
          </button>
          <button onClick={() => handleDelete(c)} aria-label={`Delete ${c.fullName}`} title="Delete customer"
            style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--text-muted)', padding: 4, display: 'inline-flex' }}>
            <Trash2 size={16} />
          </button>
        </>
      )}
    </div>
  );

  const columns: TableColumn<CustomerResponse>[] = [
    {
      key: 'customer', header: 'Customer', cell: (c) => (
        <div style={{ fontWeight: 500 }}>{c.fullName}<TagChips tags={c.tags} /></div>
      ),
    },
    {
      key: 'contact', header: 'Contact', cell: (c) => (
        <div style={{ color: 'var(--text-secondary)' }}>
          <div>{c.phoneNumber || '-'}</div>
          {c.email ? <div className="text-xs" style={{ color: 'var(--text-muted)' }}>{c.email}</div> : null}
        </div>
      ),
    },
    { key: 'orders', header: 'Orders', cell: (c) => <span style={{ fontWeight: 500 }}>{c.ordersCount}</span> },
    { key: 'spent', header: 'Total Spent', cell: (c) => <span style={{ fontWeight: 500 }}>{formatMoney(c.totalSpent, currency)}</span> },
    { key: 'status', header: 'Status', cell: (c) => <StatusTag active={isActive(c)} /> },
    { key: 'joined', header: 'Joined', cell: (c) => <span style={{ color: 'var(--text-secondary)' }}>{fmtDate(c.createdAt)}</span> },
    { key: 'actions', header: '', align: 'right', cell: rowActions },
  ];

  return (
    <div>
      {/* Header */}
      <div style={{ marginBottom: '24px' }}>
        <h1 style={{ marginBottom: '8px' }}>Customers</h1>
        <p className="text-small" style={{ color: 'var(--text-secondary)' }}>
          Everyone who has ordered from this store, plus anyone you add
        </p>
      </div>

      {/* Actions bar */}
      <div style={{ display: 'flex', gap: '12px', marginBottom: '16px', flexWrap: 'wrap', alignItems: 'center' }}>
        <SearchField
          value={searchQuery}
          onChange={setSearchQuery}
          placeholder="Search customers"
          ariaLabel="Search customers"
          style={{ flex: 1, minWidth: 250 }}
        />
        <Button variant="secondary" onClick={() => setShowFilters((v) => !v)}>
          <Filter size={16} /> Filters
        </Button>
        <Button variant="secondary" onClick={handleExport}>
          <Download size={16} /> Export
        </Button>
        {!readOnly && (
          <Button variant="primary" onClick={() => { setAddError(null); setShowAddForm(true); }}>
            <Plus size={16} /> Add Customer
          </Button>
        )}
      </div>

      {/* Filters */}
      {showFilters && (
        <div style={{ display: 'flex', gap: '12px', marginBottom: '24px', flexWrap: 'wrap' }}>
          <div style={{ minWidth: '180px' }}>
            <label className="text-xs" style={{ color: 'var(--text-secondary)', display: 'block', marginBottom: '6px' }}>Status</label>
            <Select value={filterStatus} onChange={setFilterStatus} ariaLabel="Status filter" options={[
              { value: 'all', label: 'All Statuses' },
              { value: 'active', label: 'Active' },
              { value: 'inactive', label: 'Inactive' },
            ]} />
          </div>
          <div style={{ minWidth: '180px' }}>
            <label className="text-xs" style={{ color: 'var(--text-secondary)', display: 'block', marginBottom: '6px' }}>Orders</label>
            <Select value={filterOrders} onChange={setFilterOrders} ariaLabel="Orders filter" options={[
              { value: 'all', label: 'All Orders' },
              { value: '10+', label: '10+ orders' },
              { value: '5-9', label: '5-9 orders' },
              { value: '1-4', label: '1-4 orders' },
            ]} />
          </div>
          <div style={{ minWidth: '180px' }}>
            <label className="text-xs" style={{ color: 'var(--text-secondary)', display: 'block', marginBottom: '6px' }}>Tags</label>
            <TagFilterDropdown tags={tagOptions} selectedKeys={tagFilter} onToggle={toggleTag} ariaLabel="Tags filter" />
          </div>
        </div>
      )}

      {/* Selected tags as removable chips, so they stay visible even when the filters panel
          is closed, like the active filters on other screens. */}
      {tagFilter.length > 0 && (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', marginBottom: '16px' }}>
          {tagFilter.map((key) => {
            const opt = tagOptions.find((o) => tagKey(o.name) === key);
            const name = opt?.name ?? key;
            const dot = tagColor(opt?.color ?? DEFAULT_TAG_COLOR).dot;
            return (
              <RemovableChip key={key} removeLabel={`Remove ${name} tag`} onRemove={() => toggleTag(key)}
                label={<span style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                  <span aria-hidden="true" style={{ width: 8, height: 8, borderRadius: 'var(--radius-pill)', background: dot }} />{name}
                </span>} />
            );
          })}
        </div>
      )}

      {/* List */}
      <Table
        columns={columns}
        rows={pageItems}
        getKey={(c) => c.id}
        loading={loading}
        loadingText="Loading customers…"
        error={error}
        empty={customers.length === 0
          ? 'No customers yet. They appear here once someone orders, or add one manually.'
          : 'No customers match your search or filters.'}
        renderCard={(c) => (
          <>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '12px', marginBottom: '10px' }}>
              <div style={{ minWidth: 0 }}>
                <div className="text-small" style={{ fontWeight: 500, marginBottom: '4px' }}>{c.fullName}</div>
                <div className="text-xs" style={{ color: 'var(--text-secondary)' }}>{c.phoneNumber || '-'}{c.email ? ` · ${c.email}` : ''}</div>
                <div className="text-xs" style={{ color: 'var(--text-muted)', marginTop: '2px' }}>Joined {fmtDate(c.createdAt)}</div>
                <TagChips tags={c.tags} />
              </div>
              <StatusTag active={isActive(c)} />
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span className="text-xs" style={{ color: 'var(--text-muted)' }}>{c.ordersCount} orders · {formatMoney(c.totalSpent, currency)}</span>
              {rowActions(c)}
            </div>
          </>
        )}
      />

      {/* Total count + pagination (mirrors the Products/Orders footer). */}
      {!loading && !error && filtered.length > 0 && (
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '12px', marginTop: '16px', flexWrap: 'wrap' }}>
          <span className="text-small" style={{ color: 'var(--text-secondary)' }}>
            Total {filtered.length} customer{filtered.length === 1 ? '' : 's'}
          </span>
          {totalPages > 1 && (
            <div style={{ display: 'inline-flex', alignItems: 'center', gap: '10px' }}>
              <Button variant="secondary" onClick={() => setPage(Math.max(1, currentPage - 1))} disabled={currentPage <= 1}>Prev</Button>
              <span className="text-small" style={{ color: 'var(--text-secondary)', whiteSpace: 'nowrap' }}>Page {currentPage} of {totalPages}</span>
              <Button variant="secondary" onClick={() => setPage(Math.min(totalPages, currentPage + 1))} disabled={currentPage >= totalPages}>Next</Button>
            </div>
          )}
        </div>
      )}

      {/* Add Customer modal */}
      {showAddForm && (
        <div
          role="dialog"
          aria-modal="true"
          onClick={() => !adding && setShowAddForm(false)}
          style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.45)', zIndex: 1000, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '16px' }}
        >
          <div onClick={(e) => e.stopPropagation()} style={{ background: 'var(--bg-card)', borderRadius: 'var(--radius-medium)', border: '1px solid var(--border-strong)', boxShadow: 'var(--shadow-overlay)', width: '100%', maxWidth: '420px', padding: '20px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
              <h3 style={{ fontSize: '16px', fontWeight: 600, margin: 0 }}>Add Customer</h3>
              <button onClick={() => !adding && setShowAddForm(false)} aria-label="Close" style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--text-muted)', padding: 4 }}><X size={18} /></button>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
              <FieldInput label="Name" value={newCustomer.fullName} onChange={(v) => setNewCustomer((s) => ({ ...s, fullName: v }))} maxLength={255} required />
              <FieldInput label="Phone" placeholder="+65 8123 4567" value={newCustomer.phoneNumber} onChange={(v) => setNewCustomer((s) => ({ ...s, phoneNumber: v }))} maxLength={255} helperText="Used to reach the customer on WhatsApp, and to avoid duplicates." required />
              <FieldInput label="Email" type="email" value={newCustomer.email} onChange={(v) => setNewCustomer((s) => ({ ...s, email: v }))} maxLength={255} helperText="Optional." />
              <CustomerTagEditor tags={newCustomer.tags} onChange={(tags) => setNewCustomer((s) => ({ ...s, tags }))} />
              {addError && <p className="text-small" style={{ color: 'var(--error-color)', margin: 0 }}>{addError}</p>}
            </div>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px', marginTop: '20px' }}>
              <Button variant="ghost" onClick={() => setShowAddForm(false)} disabled={adding}>Cancel</Button>
              <Button variant="primary" onClick={handleAddCustomer} disabled={adding}>{adding ? 'Adding…' : 'Add Customer'}</Button>
            </div>
          </div>
        </div>
      )}

      {/* Edit Customer modal */}
      {editingId != null && (
        <div
          role="dialog"
          aria-modal="true"
          onClick={() => !savingEdit && setEditingId(null)}
          style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.45)', zIndex: 1000, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '16px' }}
        >
          <div onClick={(e) => e.stopPropagation()} style={{ background: 'var(--bg-card)', borderRadius: 'var(--radius-medium)', border: '1px solid var(--border-strong)', boxShadow: 'var(--shadow-overlay)', width: '100%', maxWidth: '420px', padding: '20px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
              <h3 style={{ fontSize: '16px', fontWeight: 600, margin: 0 }}>Edit Customer</h3>
              <button onClick={() => !savingEdit && setEditingId(null)} aria-label="Close" style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--text-muted)', padding: 4 }}><X size={18} /></button>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
              <FieldInput label="Name" value={editForm.fullName} onChange={(v) => setEditForm((s) => ({ ...s, fullName: v }))} maxLength={255} required />
              <FieldInput label="Phone" placeholder="+65 8123 4567" value={editForm.phoneNumber} onChange={(v) => setEditForm((s) => ({ ...s, phoneNumber: v }))} maxLength={255} required />
              <FieldInput label="Email (optional)" type="email" value={editForm.email} onChange={(v) => setEditForm((s) => ({ ...s, email: v }))} maxLength={255} />

              <CustomerTagEditor tags={editForm.tags} onChange={(tags) => setEditForm((s) => ({ ...s, tags }))} />

              <p className="text-xs" style={{ color: 'var(--text-muted)', margin: 0 }}>Changes apply going forward.</p>
              {editError && <p className="text-small" style={{ color: 'var(--error-color)', margin: 0 }}>{editError}</p>}
            </div>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px', marginTop: '20px' }}>
              <Button variant="ghost" onClick={() => setEditingId(null)} disabled={savingEdit}>Cancel</Button>
              <Button variant="primary" onClick={handleUpdateCustomer} disabled={savingEdit}>{savingEdit ? 'Saving…' : 'Save Changes'}</Button>
            </div>
          </div>
        </div>
      )}

      {notice && <Toast message={notice} />}

      {deleteTarget && (
        <TypedDeleteConfirm
          title="Delete customer"
          message={`Permanently delete ${deleteTarget.fullName} and their personal details? This cannot be undone. Past orders are kept, with the name and contact recorded at the time.`}
          confirmText={deleteTarget.fullName}
          busy={deleting}
          onConfirm={confirmTypedDelete}
          onCancel={() => setDeleteTarget(null)}
        />
      )}
    </div>
  );
}
