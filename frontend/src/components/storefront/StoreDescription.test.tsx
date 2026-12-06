// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, cleanup, fireEvent } from '@testing-library/react';
import { StoreDescription } from './StoreDescription';

// jsdom does not lay text out, so drive the clamp detection by faking the two
// measurements the component reads: the computed line-height and scrollHeight.
let scrollH = 0;
const origDesc = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'scrollHeight');

beforeEach(() => {
  cleanup();
  Object.defineProperty(HTMLElement.prototype, 'scrollHeight', {
    configurable: true,
    get() { return scrollH; },
  });
  // Force a known line-height while keeping the real CSSStyleDeclaration (so
  // getByRole's accessible-name computation, which reads getPropertyValue, works).
  const realGCS = window.getComputedStyle.bind(window);
  vi.spyOn(window, 'getComputedStyle').mockImplementation((el: Element, pseudo?: string | null) => {
    const style = realGCS(el, pseudo ?? undefined);
    return new Proxy(style, {
      get(target, prop, receiver) {
        if (prop === 'lineHeight') return '18px';
        const val = Reflect.get(target, prop, receiver);
        return typeof val === 'function' ? val.bind(target) : val;
      },
    });
  });
});

afterEach(() => {
  vi.restoreAllMocks();
  if (origDesc) Object.defineProperty(HTMLElement.prototype, 'scrollHeight', origDesc);
});

describe('StoreDescription', () => {
  it('shows no More button when the text fits (not clamped)', () => {
    scrollH = 36; // 2 lines, under the 3-line (54px) threshold
    render(<StoreDescription text="Short description." />);
    expect(screen.queryByRole('button', { name: /more|less/i })).toBeNull();
  });

  it('shows More only when the text overflows, then expands and collapses', () => {
    scrollH = 120; // well over 3 lines * 18px
    render(<StoreDescription text={'A very long description '.repeat(20)} />);

    const more = screen.getByRole('button', { name: 'More' });
    expect(more.getAttribute('aria-expanded')).toBe('false');
    // Collapsed: clamped (overflow hidden; jsdom drops the -webkit-box display value).
    const p = screen.getByText(/A very long description/);
    expect(p.style.overflow).toBe('hidden');

    fireEvent.click(more);
    const less = screen.getByRole('button', { name: 'Less' });
    expect(less.getAttribute('aria-expanded')).toBe('true');
    // Expanded: no clamp.
    expect(p.style.overflow).toBe('');

    fireEvent.click(less);
    expect(screen.getByRole('button', { name: 'More' })).toBeTruthy();
    expect(p.style.overflow).toBe('hidden');
  });

  it('keeps whiteSpace pre-line on the description', () => {
    scrollH = 20;
    render(<StoreDescription text={'Line one\nLine two'} />);
    const p = screen.getByText(/Line one/);
    expect(p.style.whiteSpace).toBe('pre-line');
  });
});
