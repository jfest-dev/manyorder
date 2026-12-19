// Live "new order" stream for the merchant app. A fetch based Server Sent Events
// client (EventSource cannot send an Authorization header, and a token must never
// travel in a URL), plus a small, dependency free SSE parser. The server sends one
// event named "new-order" with a tiny JSON body {storeId, orderId, orderNumber} and
// heartbeat comment lines; it closes the connection at the edge roughly every 15
// minutes, which this client treats as a normal end and reconnects.

import { API_BASE, getToken, handleInvalidSession } from './api';

export interface NewOrderEvent {
  storeId: number;
  orderId: number;
  orderNumber: number;
}

/** One dispatched SSE record (fields gathered until a blank line). */
export interface ParsedSseEvent {
  event: string | null;
  data: string | null;
  retry: number | null;
}

/**
 * A stateful, incremental SSE parser. Feed it raw text chunks (which may be split
 * anywhere, use CRLF, LF or CR, and carry several events at once); it returns the
 * records completed by that chunk. Comment lines (": hb", ": connected") and
 * unknown fields are ignored. It never throws and never parses JSON itself.
 */
export function createSseParser() {
  let buffer = '';
  let dataLines: string[] = [];
  let eventName: string | null = null;
  let retry: number | null = null;
  let hasField = false;

  const resetRecord = () => { dataLines = []; eventName = null; hasField = false; };

  /** Pull the next complete line out of the buffer, or null when none is complete
   *  yet. A trailing lone CR is held back in case the next chunk starts with LF. */
  const takeLine = (): string | null => {
    for (let i = 0; i < buffer.length; i++) {
      const c = buffer[i];
      if (c === '\n') {
        const line = buffer.slice(0, i);
        buffer = buffer.slice(i + 1);
        return line;
      }
      if (c === '\r') {
        if (i === buffer.length - 1) return null; // maybe a CRLF split across chunks
        const skip = buffer[i + 1] === '\n' ? 2 : 1;
        const line = buffer.slice(0, i);
        buffer = buffer.slice(i + skip);
        return line;
      }
    }
    return null;
  };

  return {
    push(chunk: string): ParsedSseEvent[] {
      buffer += chunk;
      const out: ParsedSseEvent[] = [];
      let line: string | null;
      // Re-check the length each pass; takeLine shrinks the buffer as it consumes.
      // Stop when no complete line remains (takeLine returns null).
      // eslint-disable-next-line no-cond-assign
      while ((line = takeLine()) !== null) {
        if (line === '') {
          // Blank line ends the record: dispatch if it carried any field.
          if (hasField) {
            out.push({
              event: eventName,
              data: dataLines.length ? dataLines.join('\n') : null,
              retry,
            });
          }
          resetRecord();
          continue;
        }
        if (line[0] === ':') continue; // comment, ignored
        const colon = line.indexOf(':');
        const field = colon === -1 ? line : line.slice(0, colon);
        let value = colon === -1 ? '' : line.slice(colon + 1);
        if (value[0] === ' ') value = value.slice(1); // one optional leading space
        if (field === 'data') { dataLines.push(value); hasField = true; }
        else if (field === 'event') { eventName = value; hasField = true; }
        else if (field === 'retry') { if (/^\d+$/.test(value)) retry = Number(value); hasField = true; }
        else { hasField = true; } // id or anything else: counts as a field, unused
      }
      return out;
    },
  };
}

/**
 * Turn a dispatched record's data into a NewOrderEvent, or null when the JSON is
 * malformed or missing numeric fields. Never throws.
 */
export function parseNewOrder(data: string | null): NewOrderEvent | null {
  if (!data) return null;
  try {
    const obj = JSON.parse(data);
    const storeId = Number(obj?.storeId);
    const orderId = Number(obj?.orderId);
    const orderNumber = Number(obj?.orderNumber);
    if (!Number.isFinite(storeId) || !Number.isFinite(orderId) || !Number.isFinite(orderNumber)) return null;
    return { storeId, orderId, orderNumber };
  } catch {
    return null;
  }
}

export interface OrderStreamHandle {
  /** Stop the stream for good: aborts the current request and cancels any pending reconnect. */
  close(): void;
}

export interface OrderStreamOptions {
  /** A new order the signed in user may see was just created. */
  onNewOrder: (e: NewOrderEvent) => void;
  /** A connection was (re)established. `reconnected` is false only for the very
   *  first connection of this client, true for every reconnect after a drop or a
   *  normal end, so the caller can resync once per reconnect. */
  onOpen?: (info: { reconnected: boolean }) => void;
  apiBase?: string;
  getAuthToken?: () => string | null;
  /** Invoked on a 401, so the app's normal expired session handling runs. */
  onUnauthorized?: () => void;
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
 * Open the live order stream. Returns a handle whose close() stops it (on logout,
 * unmount, or when the store list empties). Reconnects with backoff on 5xx and
 * network errors, treats a clean end as a 1s reconnect, and stops without a loop on
 * 401 (handing off to the app's session handling) or any other 4xx.
 */
export function openOrderStream(opts: OrderStreamOptions): OrderStreamHandle {
  const base = opts.apiBase ?? API_BASE;
  const readToken = opts.getAuthToken ?? getToken;
  const onUnauthorized = opts.onUnauthorized ?? handleInvalidSession;
  const doFetch = opts.fetchImpl ?? ((...a: Parameters<typeof fetch>) => fetch(...a));
  const schedule = opts.setTimeoutImpl ?? ((fn, ms) => setTimeout(fn, ms));

  let aborted = false;
  let everConnected = false;
  let attempt = 0;
  let consecutiveFailures = 0;
  let warned = false;
  let controller: AbortController | null = null;
  let timer: ReturnType<typeof setTimeout> | null = null;

  const scheduleReconnect = (ms: number) => {
    if (aborted) return;
    timer = schedule(() => { timer = null; void connect(); }, ms);
  };

  const onFailure = () => {
    if (aborted) return;
    consecutiveFailures += 1;
    if (consecutiveFailures >= 3 && !warned) {
      warned = true;
      // One quiet warning only; never the token or any event data.
      console.warn('Live order stream is having trouble connecting; retrying in the background.');
    }
    const ms = delayForAttempt(attempt) + jitter();
    attempt += 1;
    scheduleReconnect(ms);
  };

  async function connect(): Promise<void> {
    if (aborted) return;
    const token = readToken();
    if (!token) { onFailure(); return; } // no session yet: back off and look again

    controller = new AbortController();
    try {
      const res = await doFetch(`${base}/merchant/orders/stream`, {
        method: 'GET',
        headers: { Authorization: `Bearer ${token}`, Accept: 'text/event-stream' },
        signal: controller.signal,
        cache: 'no-store',
      });

      if (res.status === 401) { onUnauthorized(); return; } // stop, no loop
      if (res.status >= 400 && res.status < 500) return;     // other 4xx: stop, no retry
      if (!res.ok || !res.body) throw new Error(`stream status ${res.status}`); // 5xx etc: back off

      // Connected: reset backoff and announce (reconnected on every open but the first).
      attempt = 0;
      consecutiveFailures = 0;
      warned = false;
      opts.onOpen?.({ reconnected: everConnected });
      everConnected = true;

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      const parser = createSseParser();
      // Read until the stream ends (edge cap) or is aborted.
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        const text = decoder.decode(value, { stream: true });
        for (const rec of parser.push(text)) {
          if (rec.event === 'new-order') {
            const parsed = parseNewOrder(rec.data);
            if (parsed) opts.onNewOrder(parsed);
          }
        }
      }
      // Clean end (server/edge closed it): reconnect quickly with fresh backoff.
      if (!aborted) scheduleReconnect(1000 + jitter());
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
