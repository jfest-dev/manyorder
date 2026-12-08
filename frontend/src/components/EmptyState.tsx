import type { ReactNode } from 'react';
import { Package } from 'lucide-react';

/**
 * One empty-list message, shared by the storefront product list (and its live
 * preview) and the Products screen. A box icon sits directly above the text, both
 * centred on the same vertical axis with an 8px gap: grey (#666666) 13px text, 48/24
 * padding. The caller supplies only the wording; the icon defaults to the box.
 *
 * `compact` is the in-panel variant: a single line of grey 13px text with 16px padding
 * and no icon, so an empty state sitting inside a dashboard panel or an embedded table
 * does not open a tall gap above and below the line.
 */
export function EmptyState({ text, icon, compact }: { text: string; icon?: ReactNode; compact?: boolean }) {
  if (compact) {
    return (
      <div
        style={{
          padding: '16px',
          textAlign: 'center',
          color: 'var(--text-muted)',
          fontSize: '13px',
          lineHeight: 1.4,
        }}
      >
        {text}
      </div>
    );
  }
  return (
    <div
      style={{
        padding: '48px 24px',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        gap: '8px',
        textAlign: 'center',
        color: 'var(--text-muted)',
        fontSize: '13px',
        lineHeight: 1.4,
      }}
    >
      {icon ?? <Package size={22} aria-hidden="true" />}
      <div>{text}</div>
    </div>
  );
}
