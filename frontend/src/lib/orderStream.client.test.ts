import { describe, it, expect, vi } from 'vitest';
import { openOrderStream, type NewOrderEvent } from './orderStream';

// Real microtask/timer flush (only the client's own setTimeout is stubbed via the seam).
const flush = () => new Promise((r) => setTimeout(r, 0));

/** A fake scheduler capturing the client's reconnect delays; tasks run on demand. */
function makeScheduler() {
  const tasks: { fn: () => void; ms: number }[] = [];
  return {
    tasks,
    set: ((fn: () => void, ms: number) => { const t = { fn, ms }; tasks.push(t); return t as any; }) as (fn: () => void, ms: number) => any,
    runNext: () => { const t = tasks.shift(); t?.fn(); },
  };
}

const enc = new TextEncoder();

/** A response whose stream yields the given chunks then stays open (never ends). */
function openStreamResponse(chunks: string[]) {
  let i = 0;
  return {
    ok: true, status: 200,
    body: {
      getReader: () => ({
        read: async () => {
          if (i < chunks.length) return { done: false, value: enc.encode(chunks[i++]) };
          return new Promise<never>(() => {}); // stay open
        },
      }),
    },
  } as unknown as Response;
}

/** A response whose stream ends at once (an edge-closed connection). */
function endingResponse() {
  return {
    ok: true, status: 200,
    body: { getReader: () => ({ read: async () => ({ done: true, value: undefined }) }) },
  } as unknown as Response;
}

function statusResponse(status: number) {
  return { ok: status < 400, status, body: null } as unknown as Response;
}

describe('openOrderStream client', () => {
  it('sends the Authorization bearer header and the event-stream Accept', async () => {
    const sched = makeScheduler();
    const fetchImpl = vi.fn(async () => openStreamResponse([]));
    const h = openOrderStream({
      onNewOrder: () => {}, getAuthToken: () => 'TOK', fetchImpl, setTimeoutImpl: sched.set,
    });
    await flush();
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    const [url, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toContain('/merchant/orders/stream');
    const headers = init.headers as Record<string, string>;
    expect(headers.Authorization).toBe('Bearer TOK');
    expect(headers.Accept).toBe('text/event-stream');
    h.close();
  });

  it('delivers parsed new-order events', async () => {
    const sched = makeScheduler();
    const got: NewOrderEvent[] = [];
    const fetchImpl = vi.fn(async () => openStreamResponse(['event:new-order\ndata:{"storeId":7,"orderId":5,"orderNumber":5}\n\n']));
    const h = openOrderStream({ onNewOrder: (e) => got.push(e), getAuthToken: () => 'T', fetchImpl, setTimeoutImpl: sched.set });
    await flush(); await flush();
    expect(got).toEqual([{ storeId: 7, orderId: 5, orderNumber: 5 }]);
    h.close();
  });

  it('backs off 1s, 2s, 5s, 15s and resets after a good connection', async () => {
    const sched = makeScheduler();
    let mode: 'fail' | 'good' = 'fail';
    const fetchImpl = vi.fn(async () => { if (mode === 'fail') throw new Error('net'); return endingResponse(); });
    openOrderStream({ onNewOrder: () => {}, getAuthToken: () => 'T', fetchImpl, setTimeoutImpl: sched.set });

    const near = (ms: number, base: number) => ms >= base && ms < base + 300; // base + jitter
    await flush();
    expect(near(sched.tasks[0].ms, 1000)).toBe(true);
    sched.runNext(); await flush();
    expect(near(sched.tasks[0].ms, 2000)).toBe(true);
    sched.runNext(); await flush();
    expect(near(sched.tasks[0].ms, 5000)).toBe(true);
    sched.runNext(); await flush();
    expect(near(sched.tasks[0].ms, 15000)).toBe(true);

    // A good connection (that then ends) resets the backoff: the next failure is 1s again.
    mode = 'good';
    sched.runNext(); await flush();            // connects, stream ends → ~1s reconnect
    expect(near(sched.tasks[0].ms, 1000)).toBe(true);
    mode = 'fail';
    sched.runNext(); await flush();            // fails again, from the start of the sequence
    expect(near(sched.tasks[0].ms, 1000)).toBe(true);
  });

  it('reconnects about 1s after a normal (edge-closed) end', async () => {
    const sched = makeScheduler();
    const fetchImpl = vi.fn(async () => endingResponse());
    openOrderStream({ onNewOrder: () => {}, getAuthToken: () => 'T', fetchImpl, setTimeoutImpl: sched.set });
    await flush(); await flush();
    expect(sched.tasks).toHaveLength(1);
    expect(sched.tasks[0].ms).toBeGreaterThanOrEqual(1000);
    expect(sched.tasks[0].ms).toBeLessThan(1300);
  });

  it('stops and hands off on 401 with no reconnect loop', async () => {
    const sched = makeScheduler();
    const onUnauthorized = vi.fn();
    const fetchImpl = vi.fn(async () => statusResponse(401));
    openOrderStream({ onNewOrder: () => {}, getAuthToken: () => 'T', fetchImpl, onUnauthorized, setTimeoutImpl: sched.set });
    await flush();
    expect(onUnauthorized).toHaveBeenCalledTimes(1);
    expect(sched.tasks).toHaveLength(0);
  });

  it('stops on another 4xx without retrying or signing out', async () => {
    const sched = makeScheduler();
    const onUnauthorized = vi.fn();
    const fetchImpl = vi.fn(async () => statusResponse(403));
    openOrderStream({ onNewOrder: () => {}, getAuthToken: () => 'T', fetchImpl, onUnauthorized, setTimeoutImpl: sched.set });
    await flush();
    expect(onUnauthorized).not.toHaveBeenCalled();
    expect(sched.tasks).toHaveLength(0);
  });

  it('aborts on close and schedules no further work', async () => {
    const sched = makeScheduler();
    const abort = vi.fn();
    const fetchImpl = vi.fn(async (_url: any, init: any) => {
      init.signal?.addEventListener?.('abort', abort);
      return openStreamResponse([]);
    });
    const h = openOrderStream({ onNewOrder: () => {}, getAuthToken: () => 'T', fetchImpl: fetchImpl as any, setTimeoutImpl: sched.set });
    await flush();
    h.close();
    expect(sched.tasks).toHaveLength(0);
    // A stale scheduled task (if any) would do nothing now; fetch is not called again.
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });
});
