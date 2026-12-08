/**
 * Shared Orders filter controls, so the merchant Orders filter panel and the admin Orders
 * status filter read and behave the same. The merchant panel composes several of these
 * groups; the admin status filter uses a single one. Keeping it in one place means the two
 * can't drift in look or behaviour.
 */
import { Chip } from '../Chip';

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
 *  (no option active) means "no restriction". Each option is the shared filter Chip. */
export function FilterGroup({ title, options }: { title: string; options: FilterGroupOption[] }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
      <p className="text-xs" style={{ fontWeight: 700, color: 'var(--text-secondary)', letterSpacing: '0.03em', margin: 0 }}>{title}</p>
      <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
        {options.map((o) => (
          <Chip key={o.key} label={o.label} count={o.count > 0 ? o.count : undefined}
            selected={o.active} onClick={o.onToggle} />
        ))}
      </div>
    </div>
  );
}
