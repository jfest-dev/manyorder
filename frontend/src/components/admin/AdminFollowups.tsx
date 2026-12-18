import { useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';
import {
  adminApi, ApiError, AdminFollowupRow, AdminFollowupsPage, AdminFollowupSummary,
} from '../../lib/api';
import { formatDateTimeCompact } from '../../lib/adminDatetime';
import { useMediaQuery } from '../../hooks/useMediaQuery';
import { waLink } from '../../lib/whatsapp';
import { Table, type TableColumn } from '../Table';
import { SkeletonBlock, ListCardSkeleton, useSkeletonDelay } from '../Skeleton';
import { Chip } from '../Chip';
import { Button } from '../Button';
import { Toast } from '../Toast';
import { SearchField } from '../SearchField';
import { HelpPopover } from '../HelpPopover';
import { ADMIN_FONT, adminText } from './adminTokens';
import { ADMIN_STRINGS as S } from './adminStrings';

const PAGE_SIZE = 25;
const DEBOUNCE_MS = 300;
const SNOOZE_DAYS = [3, 7, 30];
// The chips over the list: All, then the four owner stages, then the shop-level alert, in the
// order the backend reports them. Each carries a count that equals the list it opens.
const STAGE_ORDER = ['no_shop', 'no_products', 'no_orders', 'went_quiet', 'orders_waiting'];
const TAB_ORDER = ['open', 'snoozed', 'done'];

const stageLabel = (stage: string) => S.followups.stages[stage] ?? stage;

/** Last contact as a plain relative phrase: "Never", "Today" or "N days ago". The detail keeps
 *  the exact date; the list column and the card use this shorter form. */
function relativeContact(iso: string | null): string {
  if (!iso) return S.followups.contactNever;
  const then = Date.parse(iso);
  if (Number.isNaN(then)) return S.followups.contactNever;
  const days = Math.floor((Date.now() - then) / 86_400_000);
  return days <= 0 ? S.followups.contactToday : S.followups.contactAgo(days);
}

const linkBtn: React.CSSProperties = {
  background: 'none', border: 'none', padding: 0, color: 'var(--primary-solid)', cursor: 'pointer',
  fontWeight: 600, fontSize: 'inherit', textAlign: 'left',
};

// ---------- The dashboard card ----------

/** The "Owners who need help" card on the dashboard: three summary figures, the stage chips
 *  (each opens the full section on that stage), the five oldest open follow-ups, and View all.
 *  Clicking a row opens the same detail the full section uses. Tolerant of a missing summary so
 *  an older backend never breaks the dashboard. */
export function FollowupsCard({ summary, onViewAll, onOpenStore, onChanged }: {
  summary?: AdminFollowupSummary;
  onViewAll: (stage?: string) => void;
  onOpenStore: (id: number) => void;
  onChanged: () => void;
}) {
  const [detail, setDetail] = useState<AdminFollowupRow | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const showToast = (m: string) => { setToast(m); window.setTimeout(() => setToast(null), 2400); };

  const stageCounts = summary?.stageCounts ?? {};
  const top = summary?.top ?? [];
  // First load only: the parent has not handed down the summary yet.
  const showSkeleton = useSkeletonDelay(!summary);

  return (
    <section style={{ border: '1px solid var(--border-subtle)', borderRadius: 'var(--card-radius)', background: 'var(--bg-card)', boxShadow: 'var(--shadow-card)', padding: 'var(--card-padding)' }}>
      <h3 style={{ ...adminText.heading, margin: '0 0 16px', display: 'flex', alignItems: 'center', gap: 6 }}>
        {S.followups.title}<HelpPopover text={S.followups.help} />
      </h3>

      {!summary ? (
        // A row of stage chip blocks, then a list card, in the shape of the real card.
        showSkeleton ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              {Array.from({ length: 5 }).map((_, i) => (
                <SkeletonBlock key={i} width={88} height={28} radius={999} />
              ))}
            </div>
            <ListCardSkeleton rows={5} />
          </div>
        ) : null
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          {/* Three figures: owners, selling, median days to first order. */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))', gap: 16 }}>
            <Figure label={S.followups.cardOwners} value={String(summary.totalOwners)} />
            <Figure label={S.followups.cardSelling} value={String(summary.selling)} />
            <Figure label={S.followups.cardMedian} help={S.followups.cardMedianHelp}
              value={summary.medianDaysToFirstOrder == null ? S.followups.cardMedianNone : String(summary.medianDaysToFirstOrder)}
              muted={summary.medianDaysToFirstOrder == null} />
          </div>

          {/* Stage chips: each opens the full section filtered to that stage. */}
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <Chip label={S.followups.stages.all} count={stageCounts.all ?? 0} onClick={() => onViewAll()} />
            {STAGE_ORDER.map((st) => (
              <Chip key={st} label={stageLabel(st)} count={stageCounts[st] ?? 0} onClick={() => onViewAll(st)} />
            ))}
          </div>

          {/* The five oldest open follow-ups; the row opens the detail. */}
          {top.length === 0 ? (
            <div className="text-small" style={{ color: 'var(--text-secondary)' }}>{S.followups.none}</div>
          ) : (
            <Table
              embedded
              hideHeader
              phoneQuery="(max-width: 640px)"
              columns={[
                { key: 'who', cell: (r: AdminFollowupRow) => (
                  <div>
                    <div style={{ fontWeight: 600 }}>{r.name}</div>
                    <div className="text-xs" style={{ color: 'var(--text-secondary)', marginTop: 2 }}>
                      {stageLabel(r.stage)} · {S.followups.waiting(r.waitingDays)} · {relativeContact(r.lastContactAt)}
                    </div>
                  </div>
                ) },
                { key: 'shop', align: 'right', cell: (r: AdminFollowupRow) => (
                  <span className="text-xs" style={{ color: 'var(--text-muted)', whiteSpace: 'nowrap' }}>{r.shopName ?? S.followups.noShopYet}</span>
                ) },
              ]}
              rows={top}
              getKey={(r) => `${r.subjectType}:${r.subjectId}:${r.stage}`}
              onRowClick={(r) => setDetail(r)}
              aria-label={S.followups.title}
              renderCard={(r: AdminFollowupRow) => (
                <>
                  <div style={{ fontWeight: 700 }}>{r.name}</div>
                  <div className="text-xs" style={{ color: 'var(--text-secondary)', marginTop: 2 }}>
                    {stageLabel(r.stage)} · {S.followups.waiting(r.waitingDays)} · {relativeContact(r.lastContactAt)}{r.shopName ? ` · ${r.shopName}` : ''}
                  </div>
                </>
              )}
            />
          )}

          <button type="button" onClick={() => onViewAll()} style={{ ...linkBtn, fontSize: ADMIN_FONT.caption, alignSelf: 'flex-start' }}>
            {S.followups.viewAll}
          </button>
        </div>
      )}

      {detail && (
        <FollowupDetail row={detail} onClose={() => setDetail(null)} onOpenStore={onOpenStore} onToast={showToast}
          onChanged={() => { setDetail(null); onChanged(); }} />
      )}
      {toast && <Toast message={toast} />}
    </section>
  );
}

function Figure({ label, value, help, muted }: { label: string; value: string; help?: string; muted?: boolean }) {
  return (
    <div style={{ border: '1px solid var(--border-subtle)', borderRadius: 'var(--radius-medium)', background: 'var(--bg-card)', padding: 16 }}>
      <div className="text-xs" style={{ color: 'var(--text-secondary)', fontWeight: 600, display: 'flex', alignItems: 'center', gap: 6 }}>
        {label}{help && <HelpPopover text={help} />}
      </div>
      <div style={{ ...(muted ? { fontSize: ADMIN_FONT.body, color: 'var(--text-muted)', fontWeight: 600 } : adminText.metric), marginTop: 8 }}>{value}</div>
    </div>
  );
}

// ---------- The full Follow-ups section ----------

/** The full "Follow-ups" list: Open / Snoozed / Done tabs, stage chips, search, a paged table
 *  where clicking a row opens the detail with the snooze, done and WhatsApp actions. Loads one
 *  page at a time from the server; the chip and tab counts equal the lists they open. */
export function AdminFollowups({ onOpenStore, initialStage }: { onOpenStore: (id: number) => void; initialStage?: string }) {
  const [tab, setTab] = useState('open');
  const [stage, setStage] = useState<string>(initialStage && STAGE_ORDER.includes(initialStage) ? initialStage : 'all');
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);
  const [data, setData] = useState<AdminFollowupsPage | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [detail, setDetail] = useState<AdminFollowupRow | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [reloadToken, setReloadToken] = useState(0);
  const seq = useRef(0);

  const showToast = (m: string) => { setToast(m); window.setTimeout(() => setToast(null), 2400); };

  // Any filter change returns to the first page.
  useEffect(() => { setPage(1); }, [tab, stage, q]);

  useEffect(() => {
    const mySeq = ++seq.current;
    setLoading(true);
    const timer = setTimeout(() => {
      adminApi.followups({ tab, stage: stage === 'all' ? undefined : stage, q: q.trim() || undefined, page, size: PAGE_SIZE })
        .then((d) => { if (mySeq === seq.current) { setData(d); setError(null); setLoading(false); } })
        .catch((e) => { if (mySeq === seq.current) { setError(e instanceof ApiError ? e.message : S.loadError); setLoading(false); } });
    }, DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [tab, stage, q, page, reloadToken]);

  const rows = data?.content ?? [];
  const total = data?.totalElements ?? 0;
  const totalPages = data?.totalPages ?? 1;
  const stageCounts = data?.stageCounts ?? {};
  const tabCounts = data?.tabCounts ?? {};

  const columns: TableColumn<AdminFollowupRow>[] = [
    { key: 'owner', header: S.followups.colOwner, cell: (r) => (
      <div>
        <div style={{ fontWeight: 600 }}>{r.name}</div>
        {r.email && <div className="text-xs" style={{ color: 'var(--text-secondary)', marginTop: 2 }}>{r.email}</div>}
      </div>
    ) },
    { key: 'shop', header: S.followups.colShop, cell: (r) => (
      <span style={{ color: r.shopName ? 'var(--text-secondary)' : 'var(--text-muted)' }}>{r.shopName ?? S.followups.noShopYet}</span>
    ) },
    { key: 'stage', header: S.followups.colStage, cell: (r) => <span style={{ color: 'var(--text-secondary)' }}>{stageLabel(r.stage)}</span> },
    { key: 'waiting', header: S.followups.colWaiting, nowrap: true, cell: (r) => <span style={{ color: 'var(--text-secondary)' }}>{S.followups.waiting(r.waitingDays)}</span> },
    { key: 'contact', header: S.followups.colLastContact, nowrap: true, cell: (r) => (
      <span style={{ color: 'var(--text-muted)' }}>{relativeContact(r.lastContactAt)}</span>
    ) },
  ];

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <h2 style={{ ...adminText.title, margin: 0 }}>{S.followups.sectionTitle}</h2>

      {/* Tabs. */}
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        {TAB_ORDER.map((t) => (
          <Chip key={t} label={S.followups.tabs[t]} count={tabCounts[t] ?? 0} selected={tab === t} onClick={() => setTab(t)} />
        ))}
      </div>
      {/* Stage chips. */}
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <Chip label={S.followups.stages.all} count={stageCounts.all ?? 0} selected={stage === 'all'} onClick={() => setStage('all')} />
        {STAGE_ORDER.map((st) => (
          <Chip key={st} label={stageLabel(st)} count={stageCounts[st] ?? 0} selected={stage === st} onClick={() => setStage(st)} />
        ))}
      </div>

      <SearchField value={q} onChange={setQ} placeholder={S.followups.searchPlaceholder} ariaLabel={S.followups.searchPlaceholder}
        style={{ width: '100%', maxWidth: 320 }} />
      <span className="text-xs" style={{ color: 'var(--text-muted)', fontWeight: 600 }}>{S.followups.count(total)}</span>

      {error ? <div className="text-small" style={{ color: 'var(--error-color)' }}>{error}</div>
        : (
          // First load shows the Table row skeleton; a refetch keeps the rows, faded.
          <div style={{ opacity: loading && data ? 0.6 : 1 }}>
            <Table
              columns={columns}
              rows={rows}
              loading={loading}
              getKey={(r) => `${r.subjectType}:${r.subjectId}:${r.stage}`}
              onRowClick={(r) => setDetail(r)}
              empty={<div className="text-small" style={{ color: 'var(--text-muted)' }}>{S.followups.none}</div>}
              renderCard={(r) => (
                <>
                  <div style={{ fontWeight: 700 }}>{r.name}</div>
                  {r.email && <div className="text-xs" style={{ color: 'var(--text-secondary)', marginTop: 2 }}>{r.email}</div>}
                  <div className="text-xs" style={{ color: 'var(--text-muted)', marginTop: 2 }}>
                    {stageLabel(r.stage)} · {S.followups.waiting(r.waitingDays)} · {r.shopName ?? S.followups.noShopYet}
                  </div>
                </>
              )}
            />
          </div>
        )}

      {totalPages > 1 && (
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <Button variant="secondary" size="small" onClick={() => setPage((p) => Math.max(1, p - 1))} disabled={page <= 1}>{S.deleted.prev}</Button>
          <span className="text-xs" style={{ color: 'var(--text-secondary)', fontWeight: 600 }}>{S.deleted.page(page, totalPages)}</span>
          <Button variant="secondary" size="small" onClick={() => setPage((p) => Math.min(totalPages, p + 1))} disabled={page >= totalPages}>{S.deleted.next}</Button>
        </div>
      )}

      {detail && (
        <FollowupDetail row={detail} onClose={() => setDetail(null)} onOpenStore={onOpenStore} onToast={showToast}
          onChanged={() => { setDetail(null); setReloadToken((n) => n + 1); }} />
      )}
      {toast && <Toast message={toast} />}
    </div>
  );
}

// ---------- The detail (bottom sheet on phones, centered dialog on desktop) ----------

/** The follow-up detail: who the owner is, where they stopped, how long they have waited, the
 *  last contact, and the actions. The owner's phone is shown here only (never in a row). The
 *  actions depend on the current decision: an open item can be snoozed or marked done; a done
 *  or snoozed item can be reopened. Opening WhatsApp records the contact. */
function FollowupDetail({ row, onClose, onChanged, onToast, onOpenStore }: {
  row: AdminFollowupRow;
  onClose: () => void;
  onChanged: () => void;
  onToast: (m: string) => void;
  onOpenStore: (id: number) => void;
}) {
  const isMobile = useMediaQuery('(max-width: 640px)');
  const [busy, setBusy] = useState(false);
  const subject = { subjectType: row.subjectType, subjectId: row.subjectId };
  const D = S.followups.detail;
  const R = S.followups.reminder;

  // Email reminder: an owner with no shop uses remind-signup (verified email only); an owner
  // with a shop, and the order-waiting alert (a shop), use remind-owner for that shop. The
  // server keeps its once-per-three-days limit and its own audit, which the queue counts as a
  // contact, so "Last contact" updates after a send.
  const emailPath: 'signup' | 'owner' = row.subjectType === 'owner' && row.shopId == null ? 'signup' : 'owner';
  const canEmail = !!row.email && (emailPath === 'owner' ? row.shopId != null : row.emailConfirmed);

  // One template per stage drives both the email preview and the WhatsApp message. {name} falls
  // back to "there" and {shop} to "your shop", replaced everywhere they appear.
  const stageTemplate = R.templates[row.stage] ?? R.templates[emailPath === 'signup' ? 'no_shop' : 'no_products'];
  const fill = (s: string) => {
    const name = row.name?.trim() || 'there';
    const shop = row.shopName?.trim() || 'your shop';
    return s.split('{name}').join(name).split('{shop}').join(shop);
  };

  const run = async (action: () => Promise<void>, toastMsg: string) => {
    if (busy) return;
    setBusy(true);
    try { await action(); onToast(toastMsg); onChanged(); }
    catch (e) { onToast(e instanceof ApiError ? e.message : 'Action failed.'); setBusy(false); }
  };
  const snooze = (days: number) => run(() => adminApi.followupSnooze({ ...subject, stage: row.stage, days }), S.followups.toast.snoozed);
  const markDone = () => run(() => adminApi.followupDone({ ...subject, stage: row.stage }), S.followups.toast.done);
  const reopen = () => run(() => adminApi.followupReopen({ ...subject, stage: row.stage }), S.followups.toast.reopened);
  // Opening WhatsApp prefills the stage message (edited inside WhatsApp before sending). waLink
  // URL-encodes the text, so the newlines and numbered lists survive. We open it by clicking a
  // real anchor synchronously inside the handler: a link the user's own click activates is never
  // blocked, and it opens a new tab without navigating the admin tab. (window.open with the
  // noopener feature returns null, which would make any "if (!win)" fallback wrongly navigate this
  // tab.) Nothing is recorded here: the admin confirms the message was actually sent first.
  const openWhatsapp = () => {
    const url = waLink(row.phone, fill(stageTemplate.whatsapp));
    if (!url) return;
    const a = document.createElement('a');
    a.href = url;
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    document.body.appendChild(a);
    a.click();
    a.remove();
    setAskedWaSent(true);
  };
  // "Yes, I sent it" records the contact (and refreshes Last contact); "Not yet" records nothing.
  const confirmWaSent = () => {
    setAskedWaSent(false);
    run(async () => { await adminApi.followupContact(subject); }, S.followups.toast.contact);
  };
  const [preview, setPreview] = useState<{ subject: string; message: string } | null>(null);
  const [sending, setSending] = useState(false);
  const [emailError, setEmailError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  // After opening WhatsApp, ask whether the message was actually sent before recording a contact.
  // The question lives with the detail, so it clears when the detail closes.
  const [askedWaSent, setAskedWaSent] = useState(false);
  const copyEmail = () => {
    if (!row.email) return;
    navigator.clipboard?.writeText(row.email).catch(() => {});
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1500);
  };

  // The preview stays fully editable before the admin sends it.
  const openEmail = () => {
    setEmailError(null);
    setPreview({ subject: fill(stageTemplate.subject), message: fill(stageTemplate.body) });
  };
  const sendEmail = async () => {
    if (!preview || sending) return;
    setSending(true); setEmailError(null);
    const payload = { subject: preview.subject.trim(), message: preview.message.trim() };
    try {
      const res = emailPath === 'signup'
        ? await adminApi.remindSignup(row.ownerUserId as number, payload)
        : await adminApi.remindOwner(row.shopId as number, payload);
      setPreview(null);
      onToast(res.emailSent ? S.followups.toast.emailed : S.followups.toast.emailRecorded);
      onChanged();
    } catch (e) {
      setSending(false);
      setEmailError(e instanceof ApiError ? e.message : 'Could not send the reminder.');
    }
  };

  const content = (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12 }}>
        <div>
          <h3 style={{ ...adminText.heading, margin: 0 }}>{row.name}</h3>
          <div className="text-xs" style={{ color: 'var(--text-secondary)', marginTop: 2 }}>{D.waitingLine(stageLabel(row.stage), row.waitingDays)}</div>
          {S.followups.hints[row.stage] && (
            <div className="text-xs" style={{ color: 'var(--text-muted)', marginTop: 4 }}>{S.followups.hints[row.stage]}</div>
          )}
        </div>
        <button type="button" onClick={onClose} aria-label={D.close}
          style={{ display: 'inline-flex', width: 36, height: 36, flexShrink: 0, alignItems: 'center', justifyContent: 'center', border: 'none', background: 'var(--bg-card-subtle)', borderRadius: 999, cursor: 'pointer', color: 'var(--text-secondary)' }}>
          <X size={18} />
        </button>
      </div>

      {/* Facts. */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: ADMIN_FONT.body }}>
        {row.email && (
          <Line label={D.email}>
            <span>{row.email}</span>
            <button type="button" onClick={copyEmail} style={{ ...linkBtn, fontSize: ADMIN_FONT.caption, marginLeft: 8 }}>
              {copied ? S.followups.copied : S.followups.copyEmail}
            </button>
            {!row.emailConfirmed && <span className="text-xs" style={{ color: 'var(--text-muted)', marginLeft: 8 }}>{S.followups.emailNotConfirmed}</span>}
          </Line>
        )}
        {row.phone && <Line label={D.phone}><span>{row.phone}</span></Line>}
        <Line label={D.lastContact}><span style={{ color: row.lastContactAt ? undefined : 'var(--text-muted)' }}>{row.lastContactAt ? formatDateTimeCompact(row.lastContactAt) : S.followups.noContact}</span></Line>
        {row.signedUpAt && <Line label={D.signedUp}><span>{formatDateTimeCompact(row.signedUpAt)}</span></Line>}
        <Line label={S.followups.colShop}>
          {row.shopId != null
            ? <button type="button" onClick={() => onOpenStore(row.shopId as number)} style={linkBtn}>{row.shopName ?? D.openShop}</button>
            : <span style={{ color: 'var(--text-muted)' }}>{S.followups.noShopYet}</span>}
        </Line>
        {row.decisionStatus === 'snoozed' && row.snoozedUntil && (
          <Line label={D.snoozedUntil}><span>{formatDateTimeCompact(row.snoozedUntil)}</span></Line>
        )}
        {row.decisionStatus === 'done' && row.decidedAt && (
          <Line label={D.doneLabel}><span>{formatDateTimeCompact(row.decidedAt)}</span></Line>
        )}
      </div>

      {/* Actions. */}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, borderTop: '1px solid var(--border-subtle)', paddingTop: 14 }}>
        {canEmail && <Button variant="secondary" size="small" onClick={openEmail} disabled={busy}>{D.sendEmail}</Button>}
        {row.phone && <Button variant="secondary" size="small" onClick={openWhatsapp} disabled={busy}>{D.openWhatsapp}</Button>}
        {row.decisionStatus === 'done'
          ? <Button variant="secondary" size="small" onClick={reopen} disabled={busy}>{D.reopen}</Button>
          : (
            <>
              {SNOOZE_DAYS.map((d) => (
                <Button key={d} variant="secondary" size="small" onClick={() => snooze(d)} disabled={busy}>{`${D.snooze} ${D.snoozeFor(d)}`}</Button>
              ))}
              <Button variant="primary" size="small" onClick={markDone} disabled={busy}>{D.markDone}</Button>
              {row.decisionStatus === 'snoozed' && <Button variant="secondary" size="small" onClick={reopen} disabled={busy}>{D.reopen}</Button>}
            </>
          )}
      </div>

      {/* After opening WhatsApp, record a contact only once the admin confirms the message was sent. */}
      {askedWaSent && (
        <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
          <span className="text-xs" style={{ color: 'var(--text-secondary)' }}>{D.waSentQuestion}</span>
          <Button variant="primary" size="small" onClick={confirmWaSent} disabled={busy}>{D.waSentYes}</Button>
          <Button variant="secondary" size="small" onClick={() => setAskedWaSent(false)} disabled={busy}>{D.waSentNo}</Button>
        </div>
      )}
    </div>
  );

  const overlay = isMobile ? (
    <div role="dialog" aria-modal="true" aria-label={row.name} onClick={onClose}
      style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.45)', zIndex: 1200, display: 'flex', alignItems: 'flex-end' }}>
      <div onClick={(e) => e.stopPropagation()}
        style={{ width: '100%', maxHeight: '85vh', overflowY: 'auto', background: 'var(--bg-card)',
          borderTopLeftRadius: 'var(--radius-medium)', borderTopRightRadius: 'var(--radius-medium)', padding: '10px 16px 20px', boxShadow: 'var(--shadow-overlay)' }}>
        {/* Grab handle: a bottom sheet dismisses on backdrop tap or the close button. */}
        <div aria-hidden style={{ width: 36, height: 4, borderRadius: 999, background: 'var(--border-strong)', margin: '2px auto 12px' }} />
        {content}
      </div>
    </div>
  ) : (
    <div role="dialog" aria-modal="true" aria-label={row.name} onClick={onClose}
      style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.45)', zIndex: 1200, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}>
      <div onClick={(e) => e.stopPropagation()}
        style={{ width: '100%', maxWidth: 480, maxHeight: '85vh', overflowY: 'auto', background: 'var(--bg-card)', borderRadius: 'var(--radius-medium)', padding: 20, boxShadow: 'var(--shadow-overlay)' }}>
        {content}
      </div>
    </div>
  );

  return (
    <>
      {overlay}
      {preview && (
        <ReminderDialog subject={preview.subject} message={preview.message} error={emailError} sending={sending}
          onChange={setPreview} onSend={sendEmail} onCancel={() => { setPreview(null); setEmailError(null); }} />
      )}
    </>
  );
}

/** The prefilled, editable email preview (subject and message), reused from the old needs-action
 *  panel. A server error (for example the once-per-three-days limit) is shown plainly here. */
function ReminderDialog({ subject, message, error, sending, onChange, onSend, onCancel }: {
  subject: string; message: string; error: string | null; sending: boolean;
  onChange: (d: { subject: string; message: string }) => void; onSend: () => void; onCancel: () => void;
}) {
  const R = S.followups.reminder;
  return (
    <div role="dialog" aria-modal="true" aria-label={R.title} onClick={onCancel}
      style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.45)', zIndex: 1300, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}>
      <div onClick={(e) => e.stopPropagation()}
        style={{ width: '100%', maxWidth: 480, maxHeight: '85vh', overflowY: 'auto', background: 'var(--bg-card)', borderRadius: 'var(--radius-medium)', padding: 20, boxShadow: 'var(--shadow-overlay)', display: 'flex', flexDirection: 'column', gap: 12 }}>
        <h3 style={{ ...adminText.heading, margin: 0 }}>{R.title}</h3>
        <label className="text-xs" style={{ color: 'var(--text-secondary)', fontWeight: 600 }}>
          {R.subjectLabel}
          <input value={subject} maxLength={150} onChange={(e) => onChange({ subject: e.target.value, message })}
            style={{ display: 'block', width: '100%', marginTop: 4, padding: '8px 10px', borderRadius: 'var(--radius-field)', border: '1px solid var(--border-strong)', fontSize: ADMIN_FONT.body }} />
        </label>
        <label className="text-xs" style={{ color: 'var(--text-secondary)', fontWeight: 600 }}>
          {R.messageLabel}
          <textarea value={message} maxLength={2000} rows={7} onChange={(e) => onChange({ subject, message: e.target.value })}
            style={{ display: 'block', width: '100%', marginTop: 4, padding: '8px 10px', borderRadius: 'var(--radius-field)', border: '1px solid var(--border-strong)', fontSize: ADMIN_FONT.body, resize: 'vertical', fontFamily: 'inherit' }} />
        </label>
        {error && <p className="text-small" style={{ color: 'var(--error-color)', margin: 0 }}>{error}</p>}
        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
          <Button variant="secondary" onClick={onCancel} disabled={sending}>{R.cancel}</Button>
          <Button variant="primary" onClick={onSend} disabled={sending || !subject.trim() || !message.trim()}>{sending ? R.sending : R.send}</Button>
        </div>
      </div>
    </div>
  );
}

function Line({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div style={{ display: 'flex', gap: 10, alignItems: 'baseline', flexWrap: 'wrap' }}>
      <span className="text-xs" style={{ color: 'var(--text-muted)', minWidth: 90 }}>{label}</span>
      <span style={{ minWidth: 0 }}>{children}</span>
    </div>
  );
}
