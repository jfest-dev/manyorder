// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useOrderStream } from './useOrderStream';
import type { OrderStreamOptions, OrderStreamHandle } from '../lib/orderStream';

/** A fake stream opener: records each open and lets the test drive onOpen/onNewOrder. */
function makeFakeOpener() {
  const opens: { opts: OrderStreamOptions; close: ReturnType<typeof vi.fn> }[] = [];
  const open = (opts: OrderStreamOptions): OrderStreamHandle => {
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

describe('useOrderStream', () => {
  it('does not open when disabled', () => {
    const f = makeFakeOpener();
    renderHook(() => useOrderStream({ enabled: false, onNewOrder: vi.fn(), onResync: vi.fn(), open: f.open }));
    expect(f.opens).toHaveLength(0);
  });

  it('opens once on mount and closes on unmount', () => {
    const f = makeFakeOpener();
    const { unmount } = renderHook(() => useOrderStream({ enabled: true, onNewOrder: vi.fn(), onResync: vi.fn(), open: f.open }));
    expect(f.opens).toHaveLength(1);
    unmount();
    expect(f.opens[0].close).toHaveBeenCalled();
  });

  it('does not resync on the first connect, but does on a reconnect', () => {
    const f = makeFakeOpener();
    const onResync = vi.fn();
    renderHook(() => useOrderStream({ enabled: true, onNewOrder: vi.fn(), onResync, open: f.open }));
    act(() => { f.opens[0].opts.onOpen?.({ reconnected: false }); });
    expect(onResync).not.toHaveBeenCalled();
    act(() => { f.opens[0].opts.onOpen?.({ reconnected: true }); });
    expect(onResync).toHaveBeenCalledTimes(1);
  });

  it('closes when the tab hides and reopens with one resync when it shows again', () => {
    const f = makeFakeOpener();
    const onResync = vi.fn();
    renderHook(() => useOrderStream({ enabled: true, onNewOrder: vi.fn(), onResync, open: f.open }));
    expect(f.opens).toHaveLength(1);

    act(() => setHidden(true));
    expect(f.opens[0].close).toHaveBeenCalled();
    expect(onResync).not.toHaveBeenCalled();

    act(() => setHidden(false));
    expect(f.opens).toHaveLength(2);           // a fresh client for the reopen
    expect(onResync).toHaveBeenCalledTimes(1); // caught up once on return
  });

  it('passes new-order events through to the caller', () => {
    const f = makeFakeOpener();
    const onNewOrder = vi.fn();
    renderHook(() => useOrderStream({ enabled: true, onNewOrder, onResync: vi.fn(), open: f.open }));
    act(() => { f.opens[0].opts.onNewOrder({ storeId: 1, orderId: 2, orderNumber: 2 }); });
    expect(onNewOrder).toHaveBeenCalledWith({ storeId: 1, orderId: 2, orderNumber: 2 });
  });
});
