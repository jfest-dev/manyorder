import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';

/** Closes an open popover when the user clicks or taps anywhere outside `ref`, or
 *  presses Escape. Shared so every "?" help popover dismisses the same way, in one
 *  place, instead of each copying the listeners. */
function useDismiss(open: boolean, onClose: () => void, ref: React.RefObject<HTMLElement>) {
  useEffect(() => {
    if (!open) return;
    const onPointer = (e: Event) => {
      if (ref.current && !ref.current.contains(e.target as Node)) onClose();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('mousedown', onPointer);
    document.addEventListener('touchstart', onPointer);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onPointer);
      document.removeEventListener('touchstart', onPointer);
      document.removeEventListener('keydown', onKey);
    };
  }, [open, onClose, ref]);
}

const DOT_STYLE: CSSProperties = {
  width: 16, height: 16, lineHeight: '14px', borderRadius: '50%',
  border: '1px solid var(--border-strong)', background: 'var(--bg-card)',
  color: 'var(--text-secondary)', fontSize: 11, fontWeight: 700, cursor: 'pointer', padding: 0,
};

const PANEL_WIDTH = 200;
const SCREEN_MARGIN = 8;

/**
 * A small "?" help button with a popover note, for tile and section help across the
 * merchant and admin apps. Clicking the "?" toggles the note; it closes on an outside
 * click/tap and on Escape (the shared {@link useDismiss}). The note never spills past
 * the screen edge: its width is capped to the viewport and it shifts left when the
 * default anchor would run off the right, so it stays inside the screen on phones.
 */
export function HelpPopover({ text, showLabel = 'Show help', hideLabel = 'Hide help' }: {
  text: ReactNode; showLabel?: string; hideLabel?: string;
}) {
  const [open, setOpen] = useState(false);
  const wrap = useRef<HTMLSpanElement>(null);
  // Horizontal placement of the panel, computed while open so it stays on screen.
  const [pos, setPos] = useState<{ left: number; maxWidth: number }>({ left: 0, maxWidth: PANEL_WIDTH });

  useDismiss(open, () => setOpen(false), wrap);

  useLayoutEffect(() => {
    if (!open) return;
    const place = () => {
      const vw = window.innerWidth || document.documentElement.clientWidth || 0;
      const maxWidth = Math.min(PANEL_WIDTH, Math.max(0, vw - SCREEN_MARGIN * 2));
      const btn = wrap.current?.querySelector('button');
      if (!btn || !vw) { setPos({ left: 0, maxWidth: PANEL_WIDTH }); return; }
      const rect = btn.getBoundingClientRect();
      // Default anchor: the panel's left edge sits at the button's left (left: 0 in the
      // relatively-positioned wrapper). Shift it left if that runs off the right edge,
      // then make sure the left edge itself stays on screen.
      let left = 0;
      const rightOverflow = rect.left + maxWidth - (vw - SCREEN_MARGIN);
      if (rightOverflow > 0) left = -rightOverflow;
      if (rect.left + left < SCREEN_MARGIN) left = SCREEN_MARGIN - rect.left;
      setPos({ left, maxWidth });
    };
    place();
    window.addEventListener('resize', place);
    return () => window.removeEventListener('resize', place);
  }, [open]);

  return (
    <span ref={wrap} style={{ position: 'relative', display: 'inline-block' }}>
      <button type="button" aria-label={open ? hideLabel : showLabel} aria-expanded={open}
        onClick={() => setOpen((v) => !v)} style={DOT_STYLE}>?</button>
      {open && (
        <span className="text-xs" role="note" style={{
          position: 'absolute', top: 20, left: pos.left, zIndex: 5,
          width: PANEL_WIDTH, maxWidth: pos.maxWidth,
          background: 'var(--bg-card)', border: '1px solid var(--border-subtle)', borderRadius: 'var(--radius-field)',
          padding: '6px 8px', color: 'var(--text-secondary)', boxShadow: '0 2px 8px rgba(0,0,0,0.12)',
        }}>{text}</span>
      )}
    </span>
  );
}
