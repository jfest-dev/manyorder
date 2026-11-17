/**
 * Shared Orders filter controls, so the merchant Orders filter panel and the admin Orders
 * status filter read and behave the same. The merchant panel composes several of these
 * groups; the admin status filter uses a single one. Keeping it in one place means the two
 * can't drift in look or behaviour.
 */

/** One selectable option within a filter group: a pill that fills in when active and
 *  shows its count. */
export interface FilterGroupOption {
  key: string;
  label: string;
  count: number;
  active: boolean;
  onToggle: () => void;
}

/** A labelled group of multi-select option toggles, each with a count. An empty group
 *  (no option active) means "no restriction". */
export function FilterGroup({ title, options }: { title: string; options: FilterGroupOption[] }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
      <p className="text-xs" style={{ fontWeight: 700, color: 'var(--text-secondary)', letterSpacing: '0.03em', margin: 0 }}>{title}</p>
      <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
        {options.map((o) => (
          <button key={o.key} type="button" onClick={o.onToggle} aria-pressed={o.active} className="text-small"
            style={{
              padding: '7px 12px', borderRadius: 'var(--radius-pill)', cursor: 'pointer', fontWeight: 600,
              border: o.active ? '1px solid var(--primary-solid)' : '1px solid var(--border-strong)',
              background: o.active ? 'var(--primary-solid)' : 'var(--bg-card)',
              color: o.active ? 'var(--text-on-dark)' : 'var(--text-primary)',
            }}>
            {o.label}{o.count > 0 ? ` (${o.count})` : ''}
          </button>
        ))}
      </div>
    </div>
  );
}
