import type { ReactNode } from 'react';

/**
 * The one filter chip for the whole app (admin, merchant and storefront, desktop and phone),
 * so every filter chip reads and behaves the same. Guideline "Chip and tag": a pill (radius
 * 999), 28 tall, 12px side padding, 12/600 text. Neutral is soft grey with a 1px line;
 * selected is a solid fill (black, or the shop colour on the storefront) with the line
 * unchanged. An optional count sits after the label in the same text style.
 *
 * It is a chip, not a form control: use it for filters that narrow a list, not for choosing a
 * value in a form (those stay as their own controls). Callers lay several out in a container
 * that wraps or scrolls with a gap, never a joined box.
 */
export function Chip({ label, selected = false, count, onClick, selectedColor, ariaLabel }: {
  label: ReactNode;
  selected?: boolean;
  /** Optional trailing count, in the same text style as the label. */
  count?: number;
  onClick?: () => void;
  /** Fill when selected. Defaults to black; the storefront passes the shop colour. */
  selectedColor?: string;
  ariaLabel?: string;
}) {
  const fill = selectedColor ?? 'var(--primary-solid)';
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={selected}
      aria-label={ariaLabel}
      style={{
        display: 'inline-flex', alignItems: 'center', gap: 6,
        height: 28, padding: '0 12px', borderRadius: 'var(--radius-pill)',
        border: '1px solid var(--border-subtle)', // the line never changes with selection
        background: selected ? fill : 'var(--bg-card-subtle)',
        color: selected ? 'var(--text-on-dark)' : 'var(--text-secondary)',
        fontSize: 12, fontWeight: 600, lineHeight: 1, cursor: 'pointer', whiteSpace: 'nowrap',
      }}
    >
      {label}
      {count != null && <span style={{ fontWeight: 600 }}>({count})</span>}
    </button>
  );
}
