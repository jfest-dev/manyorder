import { useEffect, useRef, type CSSProperties, type ReactNode } from 'react';

/**
 * The floating chips that replaced the old top bar (decided 20 Dec 2026). A chip
 * is white with a 1px #DDDDDD line, the overlay shadow and a fully rounded shape.
 * Its parent must never set overflow:hidden, or a menu opened from the chip is
 * clipped (the bug the old top bar caused). The look lives here so every chip,
 * merchant or admin, phone or desktop, stays identical.
 */
export const chipSurface: CSSProperties = {
  background: 'var(--bg-card)',
  border: '1px solid var(--border-subtle)',
  boxShadow: 'var(--shadow-overlay)',
  borderRadius: 'var(--radius-pill)',
};

/** The spacing above and below the 44-tall chip row, so the first content element
 *  (the page title) starts 16 + 44 + 16 = 76 from the top of the scroll area. */
export const CHIP_ROW_TOP_GAP = 16;
export const CHIP_ROW_HEIGHT = 44;
export const CHIP_ROW_BOTTOM_GAP = 16;

/**
 * A sticky, transparent row of chips at the top of a scroll area. It stays in
 * place while the content scrolls underneath; the row itself has no background and
 * the gaps between chips let the content show through and let taps fall through
 * (pointer-events:none on the row, auto on each chip). overflow is visible so a
 * chip's menu is never clipped. Left chips sit at the start, right chips at the
 * end. It carries no side padding of its own, so it aligns with the scroll area's
 * own page gap, and it sits at the top of that area (place it as the first child),
 * owning the 16 of space above the chips and the 16 below before the content.
 *
 * Like the bottom pill, the chips hide when the page is scrolled down and return
 * when scrolling up or at the top (the `hidden` flag). They slide up and fade out
 * (transform and opacity only, so the reserved space never changes and the content
 * never jumps); the transition and its reduced-motion opt-out live in the CSS.
 * While hidden the row is inert and aria-hidden, so nothing in it is tappable or
 * focusable.
 */
export function ChipBar({ left, right, hidden = false }: { left?: ReactNode; right?: ReactNode; hidden?: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  // inert keeps hidden chips out of taps, the tab order and the a11y tree. It is
  // set imperatively so it works regardless of the React version's prop support.
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (hidden) el.setAttribute('inert', '');
    else el.removeAttribute('inert');
  }, [hidden]);

  return (
    <div
      ref={ref}
      className="mo-chipbar"
      aria-hidden={hidden || undefined}
      style={{
        position: 'sticky',
        top: 0,
        zIndex: 60,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: '12px',
        height: `${CHIP_ROW_HEIGHT}px`,
        paddingTop: `${CHIP_ROW_TOP_GAP}px`,
        boxSizing: 'content-box',
        marginBottom: `${CHIP_ROW_BOTTOM_GAP}px`,
        // The row floats over the content; only the chips themselves take taps.
        pointerEvents: 'none',
        overflow: 'visible',
        // Hidden: slide the whole row (its top gap included) up out of view and fade.
        transform: hidden ? `translateY(-${CHIP_ROW_TOP_GAP + CHIP_ROW_HEIGHT}px)` : 'none',
        opacity: hidden ? 0 : 1,
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: '8px', minWidth: 0 }}>{left}</div>
      <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexShrink: 0 }}>{right}</div>
    </div>
  );
}

/**
 * One chip button. Icon-only chips are a round 44 by 44 tap target; chips with a
 * label are fully rounded pills, 44 tall. Always pointer-events:auto so it stays
 * tappable inside the pass-through row.
 */
export function ChipButton({
  onClick, ariaLabel, title, children, iconOnly = false,
}: {
  onClick: () => void;
  ariaLabel: string;
  title?: string;
  children: ReactNode;
  iconOnly?: boolean;
}) {
  return (
    <button
      type="button"
      className="mo-chip"
      onClick={onClick}
      aria-label={ariaLabel}
      title={title ?? ariaLabel}
      style={{
        ...chipSurface,
        pointerEvents: 'auto',
        height: '44px',
        width: iconOnly ? '44px' : undefined,
        padding: iconOnly ? 0 : '0 14px',
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        gap: '6px',
        fontSize: '13px',
        fontWeight: 500,
        color: 'var(--text-primary)',
        cursor: 'pointer',
        whiteSpace: 'nowrap',
        flexShrink: 0,
      }}
    >
      {children}
    </button>
  );
}
