import { useEffect, useState } from 'react';

const FIELD = ['input', 'textarea', 'select'];
/** Keep the bars full for a moment after a field blurs, so moving between fields
 *  or dismissing the keyboard does not make the layout jump. */
const BLUR_GRACE_MS = 250;

function isField(node: EventTarget | null): boolean {
  const el = node as HTMLElement | null;
  if (!el || !el.tagName) return false;
  if (FIELD.includes(el.tagName.toLowerCase())) return true;
  return el.isContentEditable === true;
}

/**
 * True while the phone bars must stay full: a form field is focused (with a short
 * grace after it blurs), or any dialog, sheet or the More menu is open (detected
 * by an aria-modal or role=dialog node anywhere in the document). One light
 * MutationObserver watches for overlays so no overlay needs to opt in.
 */
export function useBarsForcedFull(): boolean {
  const [fieldFocused, setFieldFocused] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);

  useEffect(() => {
    let graceTimer = 0;
    const onFocusIn = (e: FocusEvent) => {
      if (isField(e.target)) { window.clearTimeout(graceTimer); setFieldFocused(true); }
    };
    const onFocusOut = (e: FocusEvent) => {
      if (!isField(e.target)) return;
      window.clearTimeout(graceTimer);
      graceTimer = window.setTimeout(() => setFieldFocused(false), BLUR_GRACE_MS);
    };
    document.addEventListener('focusin', onFocusIn);
    document.addEventListener('focusout', onFocusOut);
    // In case a field is already focused when this mounts.
    if (isField(document.activeElement)) setFieldFocused(true);
    return () => {
      window.clearTimeout(graceTimer);
      document.removeEventListener('focusin', onFocusIn);
      document.removeEventListener('focusout', onFocusOut);
    };
  }, []);

  useEffect(() => {
    const check = () => {
      // Guard against a mutation firing after the test environment (or page) tore
      // the document down.
      if (typeof document === 'undefined') return;
      setModalOpen(document.querySelector('[aria-modal="true"], [role="dialog"]') != null);
    };
    check();
    const observer = new MutationObserver(check);
    observer.observe(document.body, { childList: true, subtree: true });
    return () => observer.disconnect();
  }, []);

  return fieldFocused || modalOpen;
}
