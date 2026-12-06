import type { ReactNode } from 'react';
import { Package } from 'lucide-react';

/**
 * One empty-list message, shared by the storefront product list (and its live
 * preview) and the Products screen. A box icon sits directly above the text, both
 * centred on the same vertical axis with an 8px gap: grey (#666666) 13px text, 48/24
 * padding. The caller supplies only the wording; the icon defaults to the box.
 */
export function EmptyState({ text, icon }: { text: string; icon?: ReactNode }) {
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
