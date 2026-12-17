import type { ReactNode } from 'react';
import { X } from 'lucide-react';

/**
 * A selected-filter chip with a remove button, shared by the screens that show their active
 * filters as removable chips (Orders, Customers). Pill shape with a 1px line; the label may be
 * plain text or a node (for example a colour dot before a tag name). Pass removeLabel when the
 * label is a node, so the remove button still has a readable accessible name.
 */
export function RemovableChip({ label, onRemove, removeLabel }: {
  label: ReactNode;
  onRemove: () => void;
  removeLabel?: string;
}) {
  const aria = removeLabel ?? (typeof label === 'string' ? `Remove ${label}` : 'Remove');
  return (
    <span className="text-xs" style={{
      display: 'inline-flex', alignItems: 'center', gap: '6px', padding: '4px 6px 4px 10px',
      borderRadius: 'var(--radius-pill)', background: 'var(--bg-card)', border: '1px solid var(--border-strong)',
      color: 'var(--text-primary)', fontWeight: 600,
    }}>
      {label}
      <button type="button" onClick={onRemove} aria-label={aria}
        style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', width: '18px', height: '18px',
          borderRadius: 'var(--radius-pill)', border: 'none', background: 'var(--bg-card-subtle)', color: 'var(--text-secondary)', cursor: 'pointer', padding: 0 }}>
        <X size={12} />
      </button>
    </span>
  );
}
