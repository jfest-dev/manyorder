// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useStoreStream } from './useStoreStream';
import type { StoreStreamOptions, StoreStreamHandle } from '../lib/storeStream';

/** A fake stream opener: records each open and lets the test drive onStoreChanged. */
function makeFakeOpener() {
  const opens: { opts: StoreStreamOptions; close: ReturnType<typeof vi.fn> }[] = [];
  const open = (opts: StoreStreamOptions): StoreStreamHandle => {
    const close = vi.fn();
    opens.push({ opts, close });
    return { close };
  };
  return { open, opens };
}

function setHidden(hidden: boolean) {
  Object.defineProperty(document, 'hidden', { configurable: true, get: () => hidden });
  document.dispatchEvent(new Event('visibilitychange'));
}

beforeEach(() => setHidden(false));
afterEach(() => { Object.defineProperty(document, 'hidden', { configurable: true, get: () => false }); });

describe('useStoreStream', () => {
  it('does not open when disabled', () => {
    const f = makeFakeOpener();
    renderHook(() => useStoreStream({ enabled: false, slug: 'shop', onStoreChanged: vi.fn(), onReopen: vi.fn(), open: f.open }));
    expect(f.opens).toHaveLength(0);
  });

  it('does not open without a slug', () => {
    const f = makeFakeOpener();
    renderHook(() => useStoreStream({ enabled: true, slug: '', onStoreChanged: vi.fn(), onReopen: vi.fn(), open: f.open }));
    expect(f.opens).toHaveLength(0);
  });

  it('opens once on mount and closes on unmount', () => {
    const f = makeFakeOpener();
    const { unmount } = renderHook(() => useStoreStream({ enabled: true, slug: 'shop', onStoreChanged: vi.fn(), onReopen: vi.fn(), open: f.open }));
    expect(f.opens).toHaveLength(1);
    expect(f.opens[0].opts.slug).toBe('shop');
    unmount();
    expect(f.opens[0].close).toHaveBeenCalled();
  });

  it('closes when the tab hides and reopens with one quiet reload when it shows again', () => {
    const f = makeFakeOpener();
    const onReopen = vi.fn();
    renderHook(() => useStoreStream({ enabled: true, slug: 'shop', onStoreChanged: vi.fn(), onReopen, open: f.open }));
    expect(f.opens).toHaveLength(1);

    act(() => setHidden(true));
    expect(f.opens[0].close).toHaveBeenCalled();
    expect(onReopen).not.toHaveBeenCalled();

    act(() => setHidden(false));
    expect(onReopen).toHaveBeenCalledTimes(1);  // one quiet reload on return
    expect(f.opens).toHaveLength(2);            // then a fresh client reopens
  });

  it('passes a store-changed signal through to the caller', () => {
    const f = makeFakeOpener();
    const onStoreChanged = vi.fn();
    renderHook(() => useStoreStream({ enabled: true, slug: 'shop', onStoreChanged, onReopen: vi.fn(), open: f.open }));
    act(() => { f.opens[0].opts.onStoreChanged(); });
    expect(onStoreChanged).toHaveBeenCalledTimes(1);
  });

  it('does not reload or reopen on hide (no connection held while hidden)', () => {
    const f = makeFakeOpener();
    const onReopen = vi.fn();
    renderHook(() => useStoreStream({ enabled: true, slug: 'shop', onStoreChanged: vi.fn(), onReopen, open: f.open }));
    act(() => setHidden(true));
    expect(onReopen).not.toHaveBeenCalled();
    expect(f.opens).toHaveLength(1); // no new client opened while hidden
  });
});
