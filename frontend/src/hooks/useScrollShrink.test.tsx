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
  Object.defineProperty(container, 'clientHeight', { configurable: true, value: 500 });
  Object.defineProperty(container, 'scrollHeight', { configurable: true, value: 2000 }); // max = 1500
  return utils;
}

function scrollTo(top: number) {
  Object.defineProperty(container, 'scrollTop', { configurable: true, value: top });
  act(() => { container.dispatchEvent(new Event('scroll')); });
}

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
});
