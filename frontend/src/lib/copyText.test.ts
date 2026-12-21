// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { copyText } from './copyText';

const origClipboard = Object.getOwnPropertyDescriptor(navigator, 'clipboard');
const origSecure = Object.getOwnPropertyDescriptor(window, 'isSecureContext');

function setClipboard(value: unknown) {
  Object.defineProperty(navigator, 'clipboard', { value, configurable: true });
}
function setSecure(value: boolean) {
  Object.defineProperty(window, 'isSecureContext', { value, configurable: true });
}

beforeEach(() => { vi.restoreAllMocks(); });
afterEach(() => {
  if (origClipboard) Object.defineProperty(navigator, 'clipboard', origClipboard);
  if (origSecure) Object.defineProperty(window, 'isSecureContext', origSecure);
});

describe('copyText', () => {
  it('uses navigator.clipboard in a secure context', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    setClipboard({ writeText });
    setSecure(true);
    expect(await copyText('https://x/track/abc')).toBe(true);
    expect(writeText).toHaveBeenCalledWith('https://x/track/abc');
  });

  it('falls back to execCommand on an insecure http address', async () => {
    setClipboard(undefined); // navigator.clipboard is undefined over http
    setSecure(false);
    const exec = vi.fn().mockReturnValue(true);
    (document as unknown as { execCommand: unknown }).execCommand = exec;
    expect(await copyText('http://shop.example/track/abc')).toBe(true);
    expect(exec).toHaveBeenCalledWith('copy');
  });

  it('falls back to execCommand when the clipboard write throws', async () => {
    setClipboard({ writeText: vi.fn().mockRejectedValue(new Error('denied')) });
    setSecure(true);
    const exec = vi.fn().mockReturnValue(true);
    (document as unknown as { execCommand: unknown }).execCommand = exec;
    expect(await copyText('x')).toBe(true);
    expect(exec).toHaveBeenCalled();
  });

  it('returns false when both paths fail', async () => {
    setClipboard(undefined);
    setSecure(false);
    (document as unknown as { execCommand: unknown }).execCommand = vi.fn().mockReturnValue(false);
    expect(await copyText('x')).toBe(false);
  });

  it('leaves no helper focused and restores the previous focus (fallback path)', async () => {
    setClipboard(undefined); // force the textarea fallback
    setSecure(false);
    (document as unknown as { execCommand: unknown }).execCommand = vi.fn().mockReturnValue(true);
    const button = document.createElement('button');
    document.body.appendChild(button);
    button.focus();
    expect(document.activeElement).toBe(button);

    await copyText('http://shop.example/track/abc');

    // No stray textarea is left behind, and focus returns to the trigger.
    expect(document.querySelector('textarea')).toBeNull();
    expect(document.activeElement).toBe(button);
    button.remove();
  });
});
