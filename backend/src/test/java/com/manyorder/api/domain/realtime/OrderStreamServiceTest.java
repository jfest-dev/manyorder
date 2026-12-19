package com.manyorder.api.domain.realtime;

import java.io.IOException;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.Set;
import java.util.concurrent.CopyOnWriteArrayList;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.RejectedExecutionException;
import java.util.concurrent.TimeUnit;
import java.util.function.BooleanSupplier;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

import org.junit.jupiter.api.Test;
import org.springframework.web.servlet.mvc.method.annotation.ResponseBodyEmitter.DataWithMediaType;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * Unit tests for the SSE registry: store scoped fan out, the per user connection
 * cap, dead client cleanup, and the hardening guarantees: one stalled client does
 * not delay another, a full worker queue drops and removes that one client, and a
 * client's events keep their order. Writes are observed through a capturing emitter
 * that records what is written without a servlet handler.
 */
class OrderStreamServiceTest {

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
    }

    /** Service that hands out capturing emitters; worker dispatch is overridable. */
    static class TestStreamService extends OrderStreamService {
        final List<CapturingEmitter> made = new CopyOnWriteArrayList<>();
        @Override protected SseEmitter createEmitter() {
            CapturingEmitter e = new CapturingEmitter();
            made.add(e);
            return e;
        }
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
    void deliversOnlyToStreamsAllowedToSeeThatStore() {
        TestStreamService svc = new TestStreamService();
        svc.start();
        try {
            svc.open(1L, Set.of(7L));        // owner of store 7
            svc.open(2L, Set.of(9L));        // another user, store 9 only
            CapturingEmitter forSeven = svc.made.get(0);
            CapturingEmitter forNine = svc.made.get(1);

            svc.publishNewOrder(7L, 100L, 100L);

            assertTrue(await(() -> forSeven.text().contains("new-order"), 2000), "store 7 stream receives the event");
            assertTrue(forSeven.text().contains("\"orderId\":100"), "carries the order id");
            assertFalse(forNine.text().contains("new-order"), "store 9 stream must not receive another store's event");
        } finally {
            svc.stop();
        }
    }

    @Test
    void ownerWithSeveralStoresGetsEventsForAnyOfThem() {
        TestStreamService svc = new TestStreamService();
        svc.start();
        try {
            svc.open(1L, Set.of(7L, 8L));
            CapturingEmitter e = svc.made.get(0);
            svc.publishNewOrder(8L, 200L, 200L);
            assertTrue(await(() -> e.text().contains("\"storeId\":8"), 2000), "multi store owner gets an event for store 8");
        } finally {
            svc.stop();
        }
    }

    @Test
    void capsConnectionsPerUserAndEvictsTheOldest() {
        // No worker dispatch needed: just the registry bookkeeping.
        TestStreamService svc = new TestStreamService() {
            @Override protected void executeOnWorker(Runnable task) { /* ignore sends */ }
        };
        for (int i = 0; i < 7; i++) svc.open(1L, Set.of(7L));
        assertEquals(5, svc.connectionCount(1L), "at most five streams per user");
        assertEquals(5, svc.connectionCount(), "no stray registrations");
    }

    @Test
    void removesAStreamWhoseClientHasGoneOnTheNextSend() {
        // Run drains inline so the dead-send cleanup is deterministic.
        TestStreamService svc = new TestStreamService() {
            @Override protected void executeOnWorker(Runnable task) { task.run(); }
        };
        svc.open(1L, Set.of(7L));
        CapturingEmitter e = svc.made.get(0);
        assertEquals(1, svc.connectionCount());

        e.failing = true;                 // the client disconnected
        svc.publishNewOrder(7L, 1L, 1L);  // the failed send cleans the registration up

        assertEquals(0, svc.connectionCount(), "a dead stream is removed");
    }

    @Test
    void droppedAndRemovedWhenTheWorkerQueueIsFull() {
        // A full worker queue surfaces as a rejected task: drop the send, remove the client.
        TestStreamService svc = new TestStreamService() {
            @Override protected void executeOnWorker(Runnable task) { throw new RejectedExecutionException("queue full"); }
        };
        svc.open(1L, Set.of(7L));         // open enqueues the opening comment, which is rejected
        assertEquals(0, svc.connectionCount(), "a client whose send cannot be queued is removed");
    }

    @Test
    void oneStalledClientDoesNotDelayAnother() throws Exception {
        TestStreamService svc = new TestStreamService();
        svc.start();
        try {
            CountDownLatch block = new CountDownLatch(1);
            svc.open(1L, Set.of(7L));     // slow client
            svc.open(2L, Set.of(7L));     // fast client
            CapturingEmitter slow = svc.made.get(0);
            CapturingEmitter fast = svc.made.get(1);
            slow.gate = block;            // every send on the slow client blocks

            svc.publishNewOrder(7L, 42L, 42L);

            // The fast client gets the event quickly even while the slow one is stuck.
            assertTrue(await(() -> fast.text().contains("new-order"), 2000), "fast client is not delayed by the stalled one");
            assertFalse(slow.text().contains("new-order"), "the stalled client has not progressed");
            block.countDown();            // let it drain so shutdown is clean
        } finally {
            svc.stop();
        }
    }

    @Test
    void keepsEventOrderPerClient() {
        TestStreamService svc = new TestStreamService();
        svc.start();
        try {
            svc.open(1L, Set.of(7L));
            CapturingEmitter e = svc.made.get(0);
            for (long i = 1; i <= 20; i++) svc.publishNewOrder(7L, i, i);

            assertTrue(await(() -> orderIds(e).size() == 20, 3000), "all twenty events arrive");
            List<Long> ids = orderIds(e);
            List<Long> expected = new ArrayList<>();
            for (long i = 1; i <= 20; i++) expected.add(i);
            assertEquals(expected, ids, "events are delivered in the order they were published");
        } finally {
            svc.stop();
        }
    }

    private static final Pattern ORDER_ID = Pattern.compile("\"orderId\":(\\d+)");

    /** The orderId of every new-order frame the emitter received, in arrival order. */
    private static List<Long> orderIds(CapturingEmitter e) {
        List<Long> ids = new ArrayList<>();
        synchronized (e.writes) {
            for (String w : e.writes) {
                if (!w.contains("new-order")) continue;
                Matcher m = ORDER_ID.matcher(w);
                if (m.find()) ids.add(Long.parseLong(m.group(1)));
            }
        }
        return ids;
    }
}
