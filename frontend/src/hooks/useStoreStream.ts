import { useEffect, useRef } from 'react';
import { openStoreStream, type StoreStreamHandle, type StoreStreamOptions } from '../lib/storeStream';

export interface UseStoreStreamOptions {
  /** Open the stream only once the shop has loaded. */
  enabled: boolean;
  /** The store slug whose public stream to watch. */
  slug: string;
  /** The store changed: reload the shop data quietly. */
  onStoreChanged: () => void;
  /** The tab became visible again: do one quiet reload, then the stream reopens. */
  onReopen: () => void;
  /** Test seam: inject a fake stream opener. */
  open?: (opts: StoreStreamOptions) => StoreStreamHandle;
}

/**
 * Mounts the live store-changed stream for a shop page. It opens on mount (when
 * enabled), closes when the tab is hidden, and reopens when it is visible again. To
 * save battery it holds no connection while hidden. There is no timer or polling:
 * the only automatic refreshes are a store-changed signal and the visibility-return
 * reload (which runs once on return, before the stream reopens).
 */
export function useStoreStream({ enabled, slug, onStoreChanged, onReopen, open = openStoreStream }: UseStoreStreamOptions) {
  // Keep the latest callbacks in refs so a re-render never tears the stream down.
  const onStoreChangedRef = useRef(onStoreChanged);
  const onReopenRef = useRef(onReopen);
  useEffect(() => { onStoreChangedRef.current = onStoreChanged; }, [onStoreChanged]);
  useEffect(() => { onReopenRef.current = onReopen; }, [onReopen]);

  useEffect(() => {
    if (!enabled || !slug) return;
    let handle: StoreStreamHandle | null = null;

    const start = () => {
      if (handle) return;
      handle = open({ slug, onStoreChanged: () => onStoreChangedRef.current() });
    };
    const stop = () => { handle?.close(); handle = null; };

    const onVisibility = () => {
      if (document.hidden) { stop(); return; }
      onReopenRef.current(); // one quiet reload on return
      start();               // then reopen the stream
    };

    const hidden = typeof document !== 'undefined' && document.hidden;
    if (!hidden) start();
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      stop();
    };
  }, [enabled, slug, open]);
}
