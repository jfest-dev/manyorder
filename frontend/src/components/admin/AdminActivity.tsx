import { useEffect, useMemo, useState } from 'react';
import { adminApi, AdminAuditLogEntry, AdminMerchantSummary, ApiError } from '../../lib/api';
import { formatDateTime } from '../../lib/adminDatetime';
import { Select } from '../Select';
import { Button } from '../Button';
import { Table, type TableColumn } from '../Table';
import { ListCardSkeleton, useSkeletonDelay } from '../Skeleton';
import { useMediaQuery } from '../../hooks/useMediaQuery';
import { adminText } from './adminTokens';
import { readableAction, OWNER_LABEL_ACTIONS } from './adminActions';
import { ADMIN_STRINGS } from './adminStrings';

const PAGE_SIZE = 20;

interface Props {
  /** Open a store's drill-down from an Activity row. */
  onOpenStore: (id: number) => void;
}

/** Global admin audit feed: newest first, filterable by store, 20 per page, readable. */
export function AdminActivity({ onOpenStore }: Props) {
  const isMobile = useMediaQuery('(max-width: 767px)');
  const [entries, setEntries] = useState<AdminAuditLogEntry[]>([]);
  const [stores, setStores] = useState<AdminMerchantSummary[]>([]);
  const [storeFilter, setStoreFilter] = useState(''); // '' = all stores
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  // First load only: no feed yet. A store-filter refetch keeps the current feed on screen.
  const showSkeleton = useSkeletonDelay(loading && entries.length === 0 && !error);

  // Stores for the filter dropdown (loaded once).
  useEffect(() => {
    let cancelled = false;
    adminApi.listMerchants()
      .then((list) => { if (!cancelled) setStores(list); })
      .catch(() => { /* non-fatal: the filter just has no store options */ });
    return () => { cancelled = true; };
  }, []);

  // Entries, re-fetched whenever the store filter changes.
  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    setPage(1);
    adminApi.auditLog(storeFilter ? Number(storeFilter) : undefined)
      .then((e) => { if (!cancelled) setEntries(e); })
      .catch((err) => { if (!cancelled) setError(err instanceof ApiError ? err.message : 'Could not load activity'); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [storeFilter]);

  const totalPages = Math.max(1, Math.ceil(entries.length / PAGE_SIZE));
  const currentPage = Math.min(page, totalPages);
  const pageItems = useMemo(
    () => entries.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE),
    [entries, currentPage],
  );

  const storeOptions = [
    { value: '', label: 'All stores' },
    ...stores.map((s) => ({ value: String(s.id), label: s.name })),
  ];

  // Current store name by id, to fill in old rows that have no snapshot.
  const storeNameById = useMemo(() => {
    const m = new Map<number, string>();
    stores.forEach((s) => m.set(s.id, s.name));
    return m;
  }, [stores]);

  const storeNameFor = (a: AdminAuditLogEntry): string | null => {
    if (a.storeName && a.storeName.trim() !== '') return a.storeName;
    if (a.merchantId != null) return storeNameById.get(a.merchantId) ?? `Store #${a.merchantId}`;
    return null;
  };

  // The owner the action was about, for the actions whose targetLabel snapshot is an owner
  // name (follow-up and reminder actions). Null for everything else, so a product or discount
  // name is never shown as an owner.
  const ownerLabelFor = (a: AdminAuditLogEntry): string | null =>
    OWNER_LABEL_ACTIONS.has(a.action) && a.targetLabel && a.targetLabel.trim() !== '' ? a.targetLabel : null;

  // The stage recorded in the detail, in plain words. The detail's first token is the stage
  // key (snooze adds the day count after it); a detail that is not a stage key (for example
  // a product note or "whatsapp") shows nothing, so no raw key ever reaches the screen.
  const stageLabelFor = (a: AdminAuditLogEntry): string | null => {
    if (!a.detail) return null;
    const key = a.detail.trim().split(/\s+/)[0];
    return ADMIN_STRINGS.followups.stages[key] ?? null;
  };

  // How long a follow-up was snoozed, when the detail carries it ("<stage> <days>").
  const snoozeDaysFor = (a: AdminAuditLogEntry): number | null => {
    if (a.action !== 'FOLLOWUP_SNOOZE' || !a.detail) return null;
    const n = Number(a.detail.trim().split(/\s+/)[1]);
    return Number.isFinite(n) && n > 0 ? n : null;
  };

  const sec = { fontWeight: 400, color: 'var(--text-secondary)' } as const;

  // Line one: the action, the shop it was done to (clickable, once), and for a follow-up the
  // owner, the stage and how long it was snoozed. An owner with no shop shows the owner name
  // where the shop would be.
  const activityNode = (a: AdminAuditLogEntry) => {
    const storeName = storeNameFor(a);
    const owner = ownerLabelFor(a);
    const stageLabel = stageLabelFor(a);
    const snoozeDays = snoozeDaysFor(a);
    return (
      <span style={{ fontWeight: 600 }}>
        {readableAction(a.action)}
        {storeName && a.merchantId != null ? (
          <span style={sec}> · <button type="button" onClick={() => onOpenStore(a.merchantId!)}
            style={{ background: 'none', border: 'none', padding: 0, color: 'var(--primary-solid)', cursor: 'pointer', fontWeight: 600, fontSize: 'inherit' }}>{storeName}</button></span>
        ) : storeName ? <span style={sec}> · {storeName}</span> : null}
        {owner && !storeName ? <span style={sec}> · {owner}</span> : null}
        {stageLabel ? <span style={sec}> · {stageLabel}</span> : null}
        {snoozeDays ? <span style={sec}> · for {snoozeDays} {snoozeDays === 1 ? 'day' : 'days'}</span> : null}
      </span>
    );
  };

  // The actor and when it happened (and whether the owner was emailed). When the line above
  // shows a shop, the owner name goes here so it is not lost.
  const metaNode = (a: AdminAuditLogEntry) => {
    const owner = ownerLabelFor(a);
    const storeName = storeNameFor(a);
    return (
      <>
        {owner && storeName ? (
          <div className="text-xs" style={{ color: 'var(--text-secondary)', wordBreak: 'break-word' }}>{owner}</div>
        ) : null}
        <div className="text-xs" style={{ color: 'var(--text-secondary)', wordBreak: 'break-all' }}>{a.actorName || 'Platform admin'}</div>
        <div className="text-xs" style={{ color: 'var(--text-muted)' }}>
          {formatDateTime(a.createdAt)}
          {a.emailSent === true ? ' · emailed owner' : a.emailSent === false ? ' · no email' : ''}
        </div>
      </>
    );
  };

  // A feed, not a columnar table: no header row, two columns (what happened, by whom/when).
  const columns: TableColumn<AdminAuditLogEntry>[] = [
    { key: 'activity', cell: activityNode },
    { key: 'meta', align: 'right', cell: metaNode },
  ];

  return (
    <div>
      <h2 style={{ ...adminText.heading, margin: '0 0 4px' }}>Activity</h2>
      <p className="text-xs" style={{ color: 'var(--text-muted)', margin: '0 0 14px' }}>Changes platform admins made across all stores.</p>

      <div style={{ maxWidth: isMobile ? '100%' : 280, marginBottom: 14 }}>
        <Select value={storeFilter} onChange={setStoreFilter} options={storeOptions} ariaLabel="Filter by store" />
      </div>

      {error && entries.length === 0 ? (
        <p className="text-small" style={{ color: 'var(--error-color)' }}>{error}</p>
      ) : loading && entries.length === 0 ? (
        showSkeleton ? <ListCardSkeleton rows={6} /> : null
      ) : entries.length === 0 ? (
        <p className="text-small" style={{ color: 'var(--text-muted)' }}>No admin activity yet.</p>
      ) : (
        // Keep the current feed on screen while a store-filter change refetches, faded
        // rather than blanked, so changing the filter never replaces it with a Loading line.
        <div style={{ opacity: loading ? 0.6 : 1, transition: 'opacity 120ms ease' }}>
          <Table
            columns={columns}
            rows={pageItems}
            getKey={(a) => a.id}
            hideHeader
            aria-label="Admin activity"
            renderCard={(a) => (
              <>
                <div className="text-small">{activityNode(a)}</div>
                <div style={{ marginTop: 4 }}>{metaNode(a)}</div>
              </>
            )}
          />

          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, marginTop: 12, flexWrap: 'wrap' }}>
            <span className="text-xs" style={{ color: 'var(--text-secondary)' }}>
              Showing {(currentPage - 1) * PAGE_SIZE + 1} to {Math.min(currentPage * PAGE_SIZE, entries.length)} of {entries.length}
            </span>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <Button variant="secondary" size="small" onClick={() => setPage((p) => Math.max(1, p - 1))} disabled={currentPage <= 1}>Prev</Button>
              <span className="text-xs" style={{ color: 'var(--text-secondary)' }}>Page {currentPage} of {totalPages}</span>
              <Button variant="secondary" size="small" onClick={() => setPage((p) => Math.min(totalPages, p + 1))} disabled={currentPage >= totalPages}>Next</Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
