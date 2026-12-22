// Live "store changed" stream for the public storefront. A fetch based Server Sent
// Events client (no auth: the endpoint is public), reusing the SSE parser from the
// merchant order stream. The server sends one event named "store-changed" with a
// one-byte filler body (ignored here) and heartbeat comment lines, and closes the
// connection at the edge roughly every 15 minutes, which this client treats as a
// normal end and reconnects. On 404 (store gone), 429 (per IP cap) or 503 (at
// capacity) it stops silently with no retry: the tab's visibility-return reload is
// then the only refresh.

import { API_BASE } from './api';
import { createSseParser } from './orderStream';

export interface StoreStreamHandle {
  /** Stop the stream for good: aborts the current request and cancels any pending reconnect. */
  close(): void;
}

export interface StoreStreamOptions {
  /** The store slug whose public stream to open. */
  slug: string;
  /** The store changed: the caller should quietly reload its data. */
  onStoreChanged: () => void;
  apiBase?: string;
  /** Test seams. */
  fetchImpl?: typeof fetch;
  setTimeoutImpl?: (fn: () => void, ms: number) => ReturnType<typeof setTimeout>;
}

/** Backoff for the nth failed attempt: 1s, 2s, 5s, then 15s, never past 30s. */
function delayForAttempt(n: number): number {
  const seq = [1000, 2000, 5000];
  const base = n < seq.length ? seq[n] : 15000;
  return Math.min(base, 30000);
}

/** A little random jitter (0 to 300ms) so many tabs do not reconnect in lockstep. */
function jitter(): number {
  return Math.floor(Math.random() * 300);
}

/**
 * Open the live store-changed stream for a shop page. Returns a handle whose close()
 * stops it (on unmount or when the tab is hidden). Reconnects with backoff and jitter
 * on a network error or a 5xx other than 503, and treats a clean end as a quick
 * reconnect. Stops without a loop on 404, 429, 503 or any other 4xx, so a closed,
 * capped or overloaded endpoint is never hammered.
 */
export function openStoreStream(opts: StoreStreamOptions): StoreStreamHandle {
  const base = opts.apiBase ?? API_BASE;
  const doFetch = opts.fetchImpl ?? ((...a: Parameters<typeof fetch>) => fetch(...a));
  const schedule = opts.setTimeoutImpl ?? ((fn, ms) => setTimeout(fn, ms));

  let aborted = false;
  let attempt = 0;
  let controller: AbortController | null = null;
  let timer: ReturnType<typeof setTimeout> | null = null;

  const scheduleReconnect = (ms: number) => {
    if (aborted) return;
    timer = schedule(() => { timer = null; void connect(); }, ms);
  };

  const onFailure = () => {
    if (aborted) return;
    const ms = delayForAttempt(attempt) + jitter();
    attempt += 1;
    scheduleReconnect(ms);
  };

  async function connect(): Promise<void> {
    if (aborted) return;
    controller = new AbortController();
    try {
      const res = await doFetch(`${base}/public/stores/${encodeURIComponent(opts.slug)}/stream`, {
        method: 'GET',
        headers: { Accept: 'text/event-stream' },
        signal: controller.signal,
        cache: 'no-store',
      });

      // Stop silently and never retry on these: the store is gone (404), this client
      // IP is capped (429) or the service is at capacity (503). Other 4xx also stop.
      if (res.status === 404 || res.status === 429 || res.status === 503) return;
      if (res.status >= 400 && res.status < 500) return;
      if (!res.ok || !res.body) throw new Error(`stream status ${res.status}`); // other 5xx: back off

      attempt = 0; // connected: reset backoff
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      const parser = createSseParser();
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        const text = decoder.decode(value, { stream: true });
        for (const rec of parser.push(text)) {
          // The body is a filler byte; the event name alone is the signal.
          if (rec.event === 'store-changed') opts.onStoreChanged();
        }
      }
      if (!aborted) scheduleReconnect(1000 + jitter()); // clean end: reconnect soon
    } catch (err) {
      if (aborted || (err instanceof Error && err.name === 'AbortError')) return;
      onFailure();
    }
  }

  void connect();

  return {
    close() {
      aborted = true;
      if (timer) { clearTimeout(timer); timer = null; }
      try { controller?.abort(); } catch { /* already gone */ }
    },
  };
}
