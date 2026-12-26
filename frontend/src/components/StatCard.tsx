import type { ReactNode } from 'react';
import { Card } from './Card';
import { HelpPopover } from './HelpPopover';

interface StatCardProps {
  /** The icon, rendered in its colour (e.g. <DollarSign size={20} style={{ color: tint }} />). */
  icon: ReactNode;
  /** The icon's colour; the tile behind it is this colour at about 12 percent. */
  tint: string;
  label: string;
  value: ReactNode;
  /** Optional help popover shown next to the label (admin tiles use this). */
  help?: ReactNode;
  /** When set, the card is a button that toggles a drill-down. */
  onClick?: () => void;
  /** Button only: a black border marks the open/selected tile. */
  selected?: boolean;
  /** Button only: aria-expanded for the drill-down it toggles. */
  ariaExpanded?: boolean;
  /** Button only: the accessible name (the admin tiles use "Label: value"). */
  ariaLabel?: string;
  /** Optional trailing content on the value line, e.g. a trend arrow. */
  children?: ReactNode;
  /** Optional small muted note under the value, e.g. a breakdown of the number. */
  note?: ReactNode;
}

/**
 * One stat card for the whole product. A Card (radius 12, padding 20, 16 on phones) with a
 * 40px icon tile on the left (radius 8, icon in its colour, tile the same colour at ~12%),
 * and to its right the label above a 20 / 600 number. With onClick it renders as a button
 * with the same look (black border when selected), keeping the drill-down behaviour and
 * accessible name the admin tiles have. Colour follows meaning, from four colours only:
 * money/good green #10B981, counts/orders/owners blue #3B82F6, warnings amber #D97706,
 * cancelled/bad red #DC2626.
 */
export function StatCard({ icon, tint, label, value, help, onClick, selected, ariaExpanded, ariaLabel, children, note }: StatCardProps) {
  const body = (
    <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
      <div style={{
        width: '40px', height: '40px', borderRadius: '8px', background: `${tint}20`,
        display: 'flex', alignItems: 'center', justifyContent: 'center',
      }}>
        {icon}
      </div>
      <div style={{ minWidth: 0 }}>
        <p className="text-xs" style={{ color: 'var(--text-secondary)', marginBottom: '4px', ...(help ? { display: 'flex', alignItems: 'center', gap: '6px' } : null) }}>
          {label}{help ? <HelpPopover text={help} /> : null}
        </p>
        <p style={{ fontSize: '20px', fontWeight: 600, overflowWrap: 'anywhere' }}>{value}{children}</p>
        {note ? <p className="text-xs" style={{ color: 'var(--text-muted)', marginTop: '2px' }}>{note}</p> : null}
      </div>
    </div>
  );

  if (onClick) {
    return (
      <button
        type="button"
        onClick={onClick}
        aria-expanded={ariaExpanded}
        aria-label={ariaLabel}
        style={{
          borderRadius: 'var(--card-radius)',
          border: selected ? '1px solid var(--primary-solid)' : '1px solid var(--border-subtle)',
          background: 'var(--bg-card)',
          boxShadow: 'var(--shadow-card)',
          padding: 'var(--card-padding)',
          textAlign: 'left',
          cursor: 'pointer',
          font: 'inherit',
          width: '100%',
        }}
      >
        {body}
      </button>
    );
  }

  return <Card>{body}</Card>;
}
