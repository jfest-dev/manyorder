import { useEffect, useState } from 'react';

/** How far the page must move before the bars react, so a stray pixel never flips them. */
const THRESHOLD = 8;

/**
 * Watches the real content scroll container ([data-app-content]) and reports
 * whether the phone bars should shrink: true after scrolling down, false after
 * scrolling up even a little or at the very top.
 *
 * It listens passively, throttles with requestAnimationFrame, ignores moves
 * smaller than the threshold and the iOS rubber band past either edge, resets to
 * full whenever the screen changes (resetKey), and removes its listener on
 * cleanup. When not enabled (desktop, or a forced-full state) it stays false and
 * attaches nothing.
 */
export function useScrollShrink(resetKey: string, enabled: boolean): boolean {
  const [compact, setCompact] = useState(false);

  // A screen change always returns the bars to full.
  useEffect(() => { setCompact(false); }, [resetKey]);

  useEffect(() => {
    if (!enabled) { setCompact(false); return; }
    const el = document.querySelector('[data-app-content]') as HTMLElement | null;
    if (!el) return;

    let last = el.scrollTop;
    let frame = 0;
    const onScroll = () => {
      if (frame) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        const top = el.scrollTop;
        const max = el.scrollHeight - el.clientHeight;
        // Rubber band past the top or bottom edge: hold state, don't let the bounce flip it.
        if (top < 0 || top > max) { last = Math.max(0, Math.min(top, max)); return; }
        if (top <= 0) { setCompact(false); last = 0; return; } // at the top: always full
        const delta = top - last;
        if (Math.abs(delta) < THRESHOLD) return; // ignore tiny moves
        setCompact(delta > 0); // down shrinks, up restores
        last = top;
      });
    };

    el.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      el.removeEventListener('scroll', onScroll);
      if (frame) cancelAnimationFrame(frame);
    };
  }, [resetKey, enabled]);

  return enabled ? compact : false;
}
