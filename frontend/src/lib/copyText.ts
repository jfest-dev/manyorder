/**
 * Copy text to the clipboard on any address, returning whether it worked.
 *
 * navigator.clipboard only exists in a secure context (https or localhost), so
 * on a plain http LAN address it is undefined and calling it throws. We try it
 * when it is available, and otherwise fall back to a hidden textarea plus
 * document.execCommand('copy'), which still works over http. The caller shows a
 * success or failure message, so this never fails silently.
 */
export async function copyText(text: string): Promise<boolean> {
  if (typeof navigator !== 'undefined' && navigator.clipboard && window.isSecureContext) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      /* fall through to the execCommand path */
    }
  }
  try {
    // Remember what was focused so we can restore it. Selecting the helper
    // textarea focuses it; on iOS removing a still-focused element fires no
    // focusout, so anything watching focus (the bars' forced-full state) would
    // stay stuck. We blur the helper and restore the previous focus before
    // removing it, and the helper is readonly so focus watchers ignore it.
    const previouslyFocused = document.activeElement as HTMLElement | null;
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.setAttribute('readonly', '');
    textarea.setAttribute('aria-hidden', 'true');
    textarea.tabIndex = -1;
    textarea.style.position = 'fixed';
    textarea.style.top = '-9999px';
    textarea.style.opacity = '0';
    document.body.appendChild(textarea);
    textarea.select();
    textarea.setSelectionRange(0, text.length);
    const ok = document.execCommand('copy');
    // Leave no focus behind: blur the helper, then restore the previous focus,
    // all before removing the node.
    textarea.blur();
    if (previouslyFocused && previouslyFocused !== textarea && typeof previouslyFocused.focus === 'function') {
      try { previouslyFocused.focus({ preventScroll: true }); } catch { /* ignore */ }
    }
    document.body.removeChild(textarea);
    return ok;
  } catch {
    return false;
  }
}
