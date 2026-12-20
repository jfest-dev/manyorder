import { useEffect, useState } from 'react';

/** How far the page must move before the bars react, so a stray pixel never flips them. */
const THRESHOLD = 8;

/**
 * Reports whether the phone bars should shrink: true after scrolling down, false
 * after scrolling up even a little or at the very top.
 *
 * It listens for scroll on the document in the capture phase, so it reacts to
 * whatever element actually scrolls (the content container, the window, or an
 * inner scroller inside a screen) and never goes dead when that element is
 * replaced after a load or a screen change. It throttles with
 * requestAnimationFrame, tracks the last position per element so switching
 * scrollers cannot misread a delta, ignores moves smaller than the threshold and
 * the iOS rubber band past either edge, resets to full on a screen change
 * (resetKey), and attaches nothing when not enabled (desktop, or a forced-full
 * state).
 */
export function useScrollShrink(resetKey: string, enabled: boolean): boolean {
  const [compact, setCompact] = useState(false);

  // A screen change always returns the bars to full.
  useEffect(() => { setCompact(false); }, [resetKey]);

  useEffect(() => {
    if (!enabled) { setCompact(false); return; }

    // Last seen scrollTop per scrolling element, so a scroller we have not seen
    // before starts from its own baseline instead of another element's.
    const last = new WeakMap<Element, number>();
    let frame = 0;

    const onScroll = (e: Event) => {
      const t = e.target as Node | null;
      const el: Element | null =
        t == null || t === document || t === document.documentElement || t === document.body
          ? (document.scrollingElement ?? document.documentElement)
          : (t as Element);
      if (!el) return;
      if (frame) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        const top = el.scrollTop;
        const max = el.scrollHeight - el.clientHeight;
        // Rubber band past the top or bottom edge: hold state, don't let the bounce flip it.
        if (top < 0 || top > max) { last.set(el, Math.max(0, Math.min(top, max))); return; }
        if (top <= 0) { setCompact(false); last.set(el, 0); return; } // at the top: always full
        const prev = last.get(el) ?? 0;
        const delta = top - prev;
        last.set(el, top);
        if (Math.abs(delta) < THRESHOLD) return; // ignore tiny moves
        setCompact(delta > 0); // down shrinks, up restores
      });
    };

    // Capture phase: scroll does not bubble, but it is delivered to a document
    // listener during capture, so one listener covers every scroller.
    document.addEventListener('scroll', onScroll, { capture: true, passive: true });
    return () => {
      document.removeEventListener('scroll', onScroll, { capture: true });
      if (frame) cancelAnimationFrame(frame);
    };
  }, [resetKey, enabled]);

  return enabled ? compact : false;
}
