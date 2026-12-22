import { describe, it, expect, vi } from 'vitest';
import { openStoreStream } from './storeStream';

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

function endingResponse() {
  return {
    ok: true, status: 200,
    body: { getReader: () => ({ read: async () => ({ done: true, value: undefined }) }) },
  } as unknown as Response;
}

function statusResponse(status: number) {
  return { ok: status < 400, status, body: null } as unknown as Response;
}

describe('openStoreStream client', () => {
  it('opens the public slug stream with the event-stream Accept and no auth header', async () => {
    const sched = makeScheduler();
    const fetchImpl = vi.fn(async () => openStreamResponse([]));
    const h = openStoreStream({ slug: 'kirikiri-brew', onStoreChanged: () => {}, fetchImpl, setTimeoutImpl: sched.set });
    await flush();
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    const [url, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toContain('/public/stores/kirikiri-brew/stream');
    const headers = init.headers as Record<string, string>;
    expect(headers.Accept).toBe('text/event-stream');
    expect(headers.Authorization).toBeUndefined();
    h.close();
  });

  it('calls onStoreChanged for a store-changed event, ignoring the filler body', async () => {
    const sched = makeScheduler();
    const onStoreChanged = vi.fn();
    const fetchImpl = vi.fn(async () => openStreamResponse(['event:store-changed\ndata:1\n\n']));
    const h = openStoreStream({ slug: 'shop', onStoreChanged, fetchImpl, setTimeoutImpl: sched.set });
    await flush(); await flush();
    expect(onStoreChanged).toHaveBeenCalledTimes(1);
    h.close();
  });

  it('stops silently with no retry on 404, 429 and 503', async () => {
    for (const status of [404, 429, 503]) {
      const sched = makeScheduler();
      const onStoreChanged = vi.fn();
      const fetchImpl = vi.fn(async () => statusResponse(status));
      openStoreStream({ slug: 'shop', onStoreChanged, fetchImpl, setTimeoutImpl: sched.set });
      await flush();
      expect(sched.tasks, `status ${status} schedules no retry`).toHaveLength(0);
      expect(fetchImpl).toHaveBeenCalledTimes(1);
    }
  });

  it('backs off on a 5xx other than 503 and resets after a good connection', async () => {
    const sched = makeScheduler();
    let mode: 'fail' | 'good' = 'fail';
    const fetchImpl = vi.fn(async () => { if (mode === 'fail') return statusResponse(500); return endingResponse(); });
    openStoreStream({ slug: 'shop', onStoreChanged: () => {}, fetchImpl, setTimeoutImpl: sched.set });

    const near = (ms: number, base: number) => ms >= base && ms < base + 300;
    await flush();
    expect(near(sched.tasks[0].ms, 1000)).toBe(true);
    sched.runNext(); await flush();
    expect(near(sched.tasks[0].ms, 2000)).toBe(true);

    mode = 'good';
    sched.runNext(); await flush();        // connects, stream ends → ~1s reconnect
    expect(near(sched.tasks[0].ms, 1000)).toBe(true);
  });

  it('reconnects about 1s after a normal (edge-closed) end', async () => {
    const sched = makeScheduler();
    const fetchImpl = vi.fn(async () => endingResponse());
    openStoreStream({ slug: 'shop', onStoreChanged: () => {}, fetchImpl, setTimeoutImpl: sched.set });
    await flush(); await flush();
    expect(sched.tasks).toHaveLength(1);
    expect(sched.tasks[0].ms).toBeGreaterThanOrEqual(1000);
    expect(sched.tasks[0].ms).toBeLessThan(1300);
  });

  it('aborts on close and schedules no further work', async () => {
    const sched = makeScheduler();
    const abort = vi.fn();
    const fetchImpl = vi.fn(async (_url: any, init: any) => {
      init.signal?.addEventListener?.('abort', abort);
      return openStreamResponse([]);
    });
    const h = openStoreStream({ slug: 'shop', onStoreChanged: () => {}, fetchImpl: fetchImpl as any, setTimeoutImpl: sched.set });
    await flush();
    h.close();
    expect(sched.tasks).toHaveLength(0);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });
});
