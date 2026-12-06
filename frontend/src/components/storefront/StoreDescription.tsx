import { useEffect, useRef, useState, type CSSProperties } from 'react';

/** Lines shown before the description is clamped and a "More" button appears. */
const LINES = 3;

/**
 * The storefront store description. It is clamped to {@link LINES} lines; a plain
 * "More" / "Less" button appears only when the text is actually taller than the
 * clamp, and toggles the full text in place. Clamping is detected by measuring
 * (scrollHeight vs the N-line height) and re-measured whenever the width changes,
 * so the button is correct at every card width. Keeps whiteSpace pre-line.
 */
export function StoreDescription({ text }: { text: string }) {
  const ref = useRef<HTMLParagraphElement>(null);
  const [expanded, setExpanded] = useState(false);
  const [clampable, setClampable] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const measure = () => {
      const lineHeight = parseFloat(getComputedStyle(el).lineHeight);
      if (!lineHeight || Number.isNaN(lineHeight)) {
        setClampable(false);
        return;
      }
      // scrollHeight is the full content height even while the clamp is applied,
      // so this holds whether the text is currently collapsed or expanded.
      setClampable(el.scrollHeight > lineHeight * LINES + 1);
    };
    measure();
    let ro: ResizeObserver | undefined;
    if (typeof ResizeObserver !== 'undefined') {
      ro = new ResizeObserver(() => measure());
      ro.observe(el);
    }
    return () => ro?.disconnect();
  }, [text]);

  const clampStyle: CSSProperties = expanded
    ? {}
    : { display: '-webkit-box', WebkitLineClamp: LINES, WebkitBoxOrient: 'vertical', overflow: 'hidden' };

  return (
    <>
      <p
        ref={ref}
        style={{
          fontSize: '13px', color: '#6B7280', margin: '4px 0 0', lineHeight: 1.45,
          whiteSpace: 'pre-line', overflowWrap: 'anywhere', ...clampStyle,
        }}
      >
        {text}
      </p>
      {clampable && (
        <button
          type="button"
          className="sf-more"
          onClick={() => setExpanded((v) => !v)}
          aria-expanded={expanded}
          style={{
            margin: '2px 0 0', padding: 0, border: 'none', background: 'none', cursor: 'pointer',
            font: 'inherit', fontSize: '13px', fontWeight: 600, color: '#000000',
            display: 'inline-flex', alignItems: 'center', minHeight: '44px',
          }}
        >
          {expanded ? 'Less' : 'More'}
        </button>
      )}
    </>
  );
}
