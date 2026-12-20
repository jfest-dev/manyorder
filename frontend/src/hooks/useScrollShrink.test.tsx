// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, cleanup, act } from '@testing-library/react';
import { useScrollShrink } from './useScrollShrink';

function Harness({ enabled, resetKey }: { enabled: boolean; resetKey: string }) {
  const compact = useScrollShrink(resetKey, enabled);
  return <span data-testid="state">{compact ? 'compact' : 'full'}</span>;
}

let container: HTMLElement;
function setup(enabled = true, resetKey = 'orders') {
  const utils = render(
    <>
      <div data-app-content />
      <Harness enabled={enabled} resetKey={resetKey} />
    </>,
  );
  container = document.querySelector('[data-app-content]') as HTMLElement;
  sizeAsScroller(container);
  return utils;
}

/** Make an element look like a 2000px tall scroller in a 500px viewport (max = 1500). */
function sizeAsScroller(el: HTMLElement) {
  Object.defineProperty(el, 'clientHeight', { configurable: true, value: 500 });
  Object.defineProperty(el, 'scrollHeight', { configurable: true, value: 2000 });
}

function scrollEl(el: HTMLElement, top: number) {
  Object.defineProperty(el, 'scrollTop', { configurable: true, value: top });
  act(() => { el.dispatchEvent(new Event('scroll', { bubbles: false })); });
}
const scrollTo = (top: number) => scrollEl(container, top);
const state = () => screen.getByTestId('state').textContent;

beforeEach(() => {
  // Run the rAF callback synchronously so a dispatched scroll is handled at once.
  vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => { cb(0); return 0; });
  vi.stubGlobal('cancelAnimationFrame', () => {});
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe('useScrollShrink', () => {
  it('shrinks on scroll down and restores on scroll up', () => {
    setup();
    expect(state()).toBe('full');
    scrollTo(200);
    expect(state()).toBe('compact');
    scrollTo(120); // up by 80
    expect(state()).toBe('full');
  });

  it('restores to full at the very top', () => {
    setup();
    scrollTo(200);
    expect(state()).toBe('compact');
    scrollTo(0);
    expect(state()).toBe('full');
  });

  it('ignores moves smaller than the threshold', () => {
    setup();
    scrollTo(5); // below the 8px threshold from 0
    expect(state()).toBe('full');
    scrollTo(200);
    expect(state()).toBe('compact');
    scrollTo(196); // up by 4, under threshold: stays compact
    expect(state()).toBe('compact');
  });

  it('ignores the rubber band past either edge', () => {
    setup();
    scrollTo(200);
    expect(state()).toBe('compact');
    scrollTo(-30); // top overscroll
    expect(state()).toBe('compact'); // unchanged
    scrollTo(1600); // bottom overscroll (max 1500)
    expect(state()).toBe('compact'); // unchanged
  });

  it('stays full when not enabled (desktop or a forced-full state)', () => {
    setup(false);
    scrollTo(200);
    expect(state()).toBe('full');
  });

  it('resets to full when the screen changes', () => {
    const { rerender } = setup(true, 'orders');
    scrollTo(200);
    expect(state()).toBe('compact');
    rerender(
      <>
        <div data-app-content />
        <Harness enabled resetKey="products" />
      </>,
    );
    expect(state()).toBe('full');
  });

  // Regression: the hook must not bind to one element it found once. These would
  // fail if it attached a listener to a single container by query.
  it('reacts to an inner scroller that is not the app content container', () => {
    setup();
    const inner = document.createElement('div'); // a screen's own overflow area
    document.body.appendChild(inner);
    sizeAsScroller(inner);
    scrollEl(inner, 300);
    expect(state()).toBe('compact');
    inner.remove();
  });

  it('keeps working on a scroller that appears after mount', () => {
    setup();
    scrollTo(300);
    expect(state()).toBe('compact');
    scrollTo(0);
    expect(state()).toBe('full');

    // A brand new scroll container appears after the hook mounted (as happens when
    // a screen or the shell swaps its content), with no screen change: the listener
    // must react to it, not to a single element captured once at mount.
    const replacement = document.createElement('div');
    replacement.setAttribute('data-app-content', '');
    document.body.appendChild(replacement);
    sizeAsScroller(replacement);

    scrollEl(replacement, 300);
    expect(state()).toBe('compact'); // still reacts on the new element
    replacement.remove();
  });
});
