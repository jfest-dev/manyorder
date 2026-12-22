package com.manyorder.api.domain.realtime;

import java.io.IOException;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.concurrent.CopyOnWriteArrayList;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.RejectedExecutionException;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicLong;
import java.util.function.BooleanSupplier;

import org.junit.jupiter.api.Test;
import org.springframework.web.servlet.mvc.method.annotation.ResponseBodyEmitter.DataWithMediaType;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * Unit tests for the public store SSE registry: per store fan out, the per IP and
 * global caps with oldest eviction, the hardening guarantees (one stalled client
 * does not delay another, a full worker queue drops and removes that one client),
 * and the per store coalescing (first change immediate, a burst collapses into one
 * trailing signal). Writes are observed through a capturing emitter that records
 * what is written without a servlet handler.
 */
class StoreStreamServiceTest {

    /** Records written event text; can block (to simulate a stalled client) or fail. */
    static class CapturingEmitter extends SseEmitter {
        final List<String> writes = Collections.synchronizedList(new ArrayList<>());
        volatile boolean failing = false;
        volatile CountDownLatch gate = null;
        @Override
        public void send(SseEmitter.SseEventBuilder builder) throws IOException {
            if (failing) throw new IOException("dead client");
            CountDownLatch g = gate;
            if (g != null) {
                try { g.await(5, TimeUnit.SECONDS); }
                catch (InterruptedException e) { Thread.currentThread().interrupt(); throw new IOException("interrupted"); }
            }
            StringBuilder sb = new StringBuilder();
            for (DataWithMediaType d : builder.build()) {
                if (d.getData() != null) sb.append(d.getData());
            }
            writes.add(sb.toString());
        }
        String text() { return String.join("", writes); }
        int signalCount() {
            synchronized (writes) {
                return (int) writes.stream().filter(w -> w.contains("store-changed")).count();
            }
        }
    }

    /** Service that hands out capturing emitters. Worker dispatch, the coalescing
     *  clock, the trailing scheduler and the caps are all overridable for tests. */
    static class TestStreamService extends StoreStreamService {
        final List<CapturingEmitter> made = new CopyOnWriteArrayList<>();
        final List<Runnable> trailing = new CopyOnWriteArrayList<>();
        final AtomicLong clock = new AtomicLong(0);
        volatile boolean useFakeClock = false;
        volatile boolean captureSchedule = false;
        volatile boolean inlineWorker = false;
        volatile boolean ignoreSends = false;
        volatile int perStore = MAX_PER_STORE;
        volatile int perIp = MAX_PER_IP;
        volatile int global = MAX_GLOBAL;

        @Override protected SseEmitter createEmitter() {
            CapturingEmitter e = new CapturingEmitter();
            made.add(e);
            return e;
        }
        @Override protected void executeOnWorker(Runnable task) {
            if (ignoreSends) return;
            if (inlineWorker) { task.run(); return; }
            super.executeOnWorker(task);
        }
        @Override protected long nowMs() { return useFakeClock ? clock.get() : super.nowMs(); }
        @Override protected void schedule(Runnable task, long delayMs) {
            if (captureSchedule) { trailing.add(task); return; }
            super.schedule(task, delayMs);
        }
        @Override protected int maxPerStore() { return perStore; }
        @Override protected int maxPerIp() { return perIp; }
        @Override protected int maxGlobal() { return global; }
    }

    private static boolean await(BooleanSupplier cond, long ms) {
        long end = System.currentTimeMillis() + ms;
        while (System.currentTimeMillis() < end) {
            if (cond.getAsBoolean()) return true;
            try { Thread.sleep(20); } catch (InterruptedException e) { Thread.currentThread().interrupt(); return false; }
        }
        return cond.getAsBoolean();
    }

    @Test
    void deliversOnlyToStreamsWatchingThatStore() {
        TestStreamService svc = new TestStreamService();
        svc.start();
        try {
            svc.open(7L, "1.1.1.1");
            svc.open(9L, "2.2.2.2");
            CapturingEmitter forSeven = svc.made.get(0);
            CapturingEmitter forNine = svc.made.get(1);

            svc.publishStoreChanged(7L);

            assertTrue(await(() -> forSeven.text().contains("store-changed"), 2000), "store 7 stream receives the signal");
            assertFalse(forNine.text().contains("store-changed"), "store 9 stream must not receive another store's signal");
        } finally {
            svc.stop();
        }
    }

    @Test
    void capsConnectionsPerStoreAndEvictsTheOldest() {
        TestStreamService svc = new TestStreamService();
        svc.ignoreSends = true;     // registry bookkeeping only
        svc.perStore = 3;
        for (int i = 0; i < 5; i++) svc.open(7L, "ip-" + i);   // distinct IPs so the per IP cap does not interfere
        assertEquals(3, svc.connectionCount(7L), "at most three streams per store");
        assertEquals(3, svc.connectionCount(), "no stray registrations");
    }

    @Test
    void refusesTheNextStreamOverThePerIpCap() {
        TestStreamService svc = new TestStreamService();
        svc.ignoreSends = true;
        svc.perIp = 4;
        for (int i = 0; i < 4; i++) svc.open(7L, "5.5.5.5");
        assertEquals(4, svc.ipCount("5.5.5.5"), "four streams from one IP are allowed");

        StoreStreamService.StreamLimitExceededException ex = assertThrows(
                StoreStreamService.StreamLimitExceededException.class,
                () -> svc.open(7L, "5.5.5.5"), "the fifth is refused");
        assertFalse(ex.isGlobal(), "refused by the per IP cap, not the global ceiling");
        assertEquals(4, svc.ipCount("5.5.5.5"), "a refused open does not count");
    }

    @Test
    void refusesANewStreamOverTheGlobalCeiling() {
        TestStreamService svc = new TestStreamService();
        svc.ignoreSends = true;
        svc.global = 2;
        svc.open(7L, "a");
        svc.open(8L, "b");
        assertEquals(2, svc.globalCount());

        StoreStreamService.StreamLimitExceededException ex = assertThrows(
                StoreStreamService.StreamLimitExceededException.class,
                () -> svc.open(9L, "c"), "past the global ceiling a new open is refused");
        assertTrue(ex.isGlobal(), "refused by the global ceiling");
        assertEquals(2, svc.globalCount(), "a refused open does not count");
    }

    @Test
    void releasesCountsWhenAStreamIsRemoved() {
        TestStreamService svc = new TestStreamService() {
            @Override protected void executeOnWorker(Runnable task) { task.run(); }
        };
        svc.open(7L, "9.9.9.9");
        CapturingEmitter e = svc.made.get(0);
        assertEquals(1, svc.connectionCount());
        assertEquals(1, svc.ipCount("9.9.9.9"));
        assertEquals(1, svc.globalCount());

        e.failing = true;               // the client disconnected
        svc.publishStoreChanged(7L);    // the failed send cleans the registration up

        assertEquals(0, svc.connectionCount(), "a dead stream is removed");
        assertEquals(0, svc.ipCount("9.9.9.9"), "its IP count is released");
        assertEquals(0, svc.globalCount(), "its global count is released");
    }

    @Test
    void droppedAndRemovedWhenTheWorkerQueueIsFull() {
        TestStreamService svc = new TestStreamService() {
            @Override protected void executeOnWorker(Runnable task) { throw new RejectedExecutionException("queue full"); }
        };
        svc.open(7L, "3.3.3.3");        // open enqueues the opening comment, which is rejected
        assertEquals(0, svc.connectionCount(), "a client whose send cannot be queued is removed");
        assertEquals(0, svc.globalCount(), "and its counts are released");
    }

    @Test
    void oneStalledClientDoesNotDelayAnother() throws Exception {
        TestStreamService svc = new TestStreamService();
        svc.start();
        try {
            CountDownLatch block = new CountDownLatch(1);
            svc.open(7L, "slow-ip");     // slow client
            svc.open(7L, "fast-ip");     // fast client, same store
            CapturingEmitter slow = svc.made.get(0);
            CapturingEmitter fast = svc.made.get(1);
            slow.gate = block;           // every send on the slow client blocks

            svc.publishStoreChanged(7L);

            assertTrue(await(() -> fast.text().contains("store-changed"), 2000), "fast client is not delayed by the stalled one");
            assertFalse(slow.text().contains("store-changed"), "the stalled client has not progressed");
            block.countDown();           // let it drain so shutdown is clean
        } finally {
            svc.stop();
        }
    }

    @Test
    void firstChangeIsImmediateAndABurstCollapsesIntoOneTrailingSignal() {
        TestStreamService svc = new TestStreamService();
        svc.inlineWorker = true;         // sends happen synchronously, so writes are countable
        svc.useFakeClock = true;
        svc.captureSchedule = true;      // trailing send is captured, not timer driven
        svc.clock.set(0);
        svc.open(7L, "burst-ip");
        CapturingEmitter e = svc.made.get(0);

        // Five changes inside the same window: the first goes out at once, the rest collapse.
        for (int i = 0; i < 5; i++) svc.publishStoreChanged(7L);
        assertEquals(1, e.signalCount(), "only the leading change is sent immediately");
        assertEquals(1, svc.trailing.size(), "exactly one trailing send is scheduled for the burst");

        svc.trailing.get(0).run();       // the window elapses
        assertEquals(2, e.signalCount(), "the burst adds exactly one trailing signal");
        assertTrue(svc.trailing.size() == 1, "no extra trailing sends were scheduled");
    }

    @Test
    void changesSpacedBeyondTheWindowAreEachSentImmediately() {
        TestStreamService svc = new TestStreamService();
        svc.inlineWorker = true;
        svc.useFakeClock = true;
        svc.captureSchedule = true;
        svc.clock.set(0);
        svc.open(7L, "spaced-ip");
        CapturingEmitter e = svc.made.get(0);

        svc.publishStoreChanged(7L);
        svc.clock.set(StoreStreamService.COALESCE_MS);       // a full window later
        svc.publishStoreChanged(7L);
        svc.clock.set(StoreStreamService.COALESCE_MS * 2);
        svc.publishStoreChanged(7L);

        assertEquals(3, e.signalCount(), "well spaced changes are each sent at once");
        assertEquals(0, svc.trailing.size(), "no trailing send is needed when changes are spaced out");
    }
}
