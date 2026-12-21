import { useEffect, useState } from 'react';

const FIELD = ['input', 'textarea', 'select'];
/** Keep the bars full for a moment after a field blurs, so moving between fields
 *  or dismissing the keyboard does not make the layout jump. */
const BLUR_GRACE_MS = 250;

/**
 * A real, user-editable field. Readonly, disabled, aria-hidden or unfocusable
 * (tabIndex -1) inputs are NOT fields: the copy-link fallback focuses an
 * off-screen readonly textarea, and treating that as a field is what used to
 * leave the bars stuck full.
 */
function isField(node: EventTarget | null): boolean {
  const el = node as HTMLElement | null;
  if (!el || !el.tagName) return false;
  const tag = el.tagName.toLowerCase();
  if (!FIELD.includes(tag) && el.isContentEditable !== true) return false;
  const input = el as HTMLInputElement & HTMLTextAreaElement;
  if (input.readOnly === true || input.disabled === true) return false;
  if (el.getAttribute('aria-hidden') === 'true') return false;
  if (el.tabIndex === -1) return false;
  return true;
}

/**
 * True while the bars must stay full: a form field is focused (with a short grace
 * after it blurs), or any dialog, sheet, the More menu or a menu opened from a chip
 * (the store switcher, the date range panel) is open, detected by an aria-modal,
 * role=dialog or role=menu node anywhere in the document. One light MutationObserver
 * watches for overlays so no overlay needs to opt in.
 */
export function useBarsForcedFull(): boolean {
  const [fieldFocused, setFieldFocused] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);

  useEffect(() => {
    let graceTimer = 0;
    let focused = false; // mirror of fieldFocused, readable inside the observer
    const set = (v: boolean) => { focused = v; setFieldFocused(v); };
    const clearGrace = () => window.clearTimeout(graceTimer);

    const onFocusIn = (e: FocusEvent) => {
      if (isField(e.target)) { clearGrace(); set(true); }
    };
    const onFocusOut = (e: FocusEvent) => {
      if (!isField(e.target)) return;
      clearGrace();
      graceTimer = window.setTimeout(() => set(false), BLUR_GRACE_MS);
    };
    document.addEventListener('focusin', onFocusIn);
    document.addEventListener('focusout', onFocusOut);
    // In case a field is already focused when this mounts.
    if (isField(document.activeElement)) set(true);

    // A focused field removed from the DOM fires no focusout on iOS, which would
    // leave the bars stuck full. When the DOM changes and nothing editable is
    // focused any more, clear at once (no grace: the field is already gone).
    const observer = new MutationObserver(() => {
      if (typeof document === 'undefined') return;
      if (focused && !isField(document.activeElement)) { clearGrace(); set(false); }
    });
    observer.observe(document.body, { childList: true, subtree: true });

    return () => {
      clearGrace();
      document.removeEventListener('focusin', onFocusIn);
      document.removeEventListener('focusout', onFocusOut);
      observer.disconnect();
    };
  }, []);

  useEffect(() => {
    const check = () => {
      // Guard against a mutation firing after the test environment (or page) tore
      // the document down.
      if (typeof document === 'undefined') return;
      setModalOpen(document.querySelector('[aria-modal="true"], [role="dialog"], [role="menu"]') != null);
    };
    check();
    const observer = new MutationObserver(check);
    observer.observe(document.body, { childList: true, subtree: true });
    return () => observer.disconnect();
  }, []);

  return fieldFocused || modalOpen;
}
