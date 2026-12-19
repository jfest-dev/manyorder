import { useEffect, useRef } from 'react';
import { openOrderStream, type NewOrderEvent, type OrderStreamHandle, type OrderStreamOptions } from '../lib/orderStream';

export interface UseOrderStreamOptions {
  /** Open the stream only for a signed in merchant/staff session with at least one
   *  store. Admin, the storefront and the track page pass false (or never mount it). */
  enabled: boolean;
  /** A new order the user may see was created. */
  onNewOrder: (e: NewOrderEvent) => void;
  /** Do one unseen count refresh and tell the open Orders screen to quietly reload.
   *  Called once per reopen (tab becomes visible) and once per reconnect, never on
   *  the very first connect. */
  onResync: () => void;
  /** Test seam: inject a fake stream opener. */
  open?: (opts: OrderStreamOptions) => OrderStreamHandle;
}

/**
 * Mounts the live order stream once for the merchant app. It opens on mount (when
 * enabled), closes when the tab is hidden and reopens when it is visible again, and
 * closes on logout, unmount or an empty store list (enabled flips to false). To save
 * battery it holds no connection while hidden. Every reopen and every reconnect fires
 * onResync so a missed order is caught by one count refresh and one quiet Orders reload.
 */
export function useOrderStream({ enabled, onNewOrder, onResync, open = openOrderStream }: UseOrderStreamOptions) {
  // Keep the latest callbacks in refs so a re-render never tears the stream down.
  const onNewOrderRef = useRef(onNewOrder);
  const onResyncRef = useRef(onResync);
  useEffect(() => { onNewOrderRef.current = onNewOrder; }, [onNewOrder]);
  useEffect(() => { onResyncRef.current = onResync; }, [onResync]);

  useEffect(() => {
    if (!enabled) return;
    let handle: OrderStreamHandle | null = null;

    const start = () => {
      if (handle) return;
      handle = open({
        onNewOrder: (e) => onNewOrderRef.current(e),
        // A reconnect inside one client (after a drop or a normal end) resyncs; the
        // first connect of a client does not (the reopen path below resyncs instead).
        onOpen: ({ reconnected }) => { if (reconnected) onResyncRef.current(); },
      });
    };
    const stop = () => { handle?.close(); handle = null; };

    const onVisibility = () => {
      if (document.hidden) { stop(); return; }
      start();            // fresh client for this reopen
      onResyncRef.current(); // catch anything missed while hidden
    };

    const hidden = typeof document !== 'undefined' && document.hidden;
    if (!hidden) start();
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      stop();
    };
  }, [enabled, open]);
}
