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
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.setAttribute('readonly', '');
    textarea.style.position = 'fixed';
    textarea.style.top = '-9999px';
    textarea.style.opacity = '0';
    document.body.appendChild(textarea);
    textarea.select();
    textarea.setSelectionRange(0, text.length);
    const ok = document.execCommand('copy');
    document.body.removeChild(textarea);
    return ok;
  } catch {
    return false;
  }
}
