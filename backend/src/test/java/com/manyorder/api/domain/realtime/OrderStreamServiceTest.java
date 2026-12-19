package com.manyorder.api.domain.realtime;

import java.io.IOException;
import java.util.List;
import java.util.Set;
import java.util.concurrent.CopyOnWriteArrayList;

import org.junit.jupiter.api.Test;
import org.springframework.web.servlet.mvc.method.annotation.ResponseBodyEmitter.DataWithMediaType;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * Unit tests for the SSE registry: store scoped fan out, the per user connection
 * cap, and cleanup of a dead client. The heartbeat scheduler is never started here
 * (no @PostConstruct in a plain new()), so only explicit sends are observed via a
 * capturing emitter that records what is written without a servlet handler.
 */
class OrderStreamServiceTest {

    /** Records written event text, and can simulate a dead client that fails sends. */
    static class CapturingEmitter extends SseEmitter {
        final StringBuilder sb = new StringBuilder();
        volatile boolean failing = false;
        @Override
        public void send(SseEmitter.SseEventBuilder builder) throws IOException {
            if (failing) throw new IOException("dead client");
            for (DataWithMediaType d : builder.build()) {
                if (d.getData() != null) sb.append(d.getData());
            }
        }
        String text() { return sb.toString(); }
    }

    /** A service that hands out capturing emitters instead of real ones. */
    static class TestStreamService extends OrderStreamService {
        final List<CapturingEmitter> made = new CopyOnWriteArrayList<>();
        @Override
        protected SseEmitter createEmitter() {
            CapturingEmitter e = new CapturingEmitter();
            made.add(e);
            return e;
        }
    }

    @Test
    void deliversOnlyToStreamsAllowedToSeeThatStore() {
        TestStreamService svc = new TestStreamService();
        svc.open(1L, Set.of(7L));        // owner of store 7
        svc.open(2L, Set.of(9L));        // another user, store 9 only
        CapturingEmitter forSeven = svc.made.get(0);
        CapturingEmitter forNine = svc.made.get(1);

        svc.publishNewOrder(7L, 100L, 100L);

        assertTrue(forSeven.text().contains("new-order"), "store 7 stream receives the event");
        assertTrue(forSeven.text().contains("\"orderId\":100"), "carries the order id");
        assertFalse(forNine.text().contains("new-order"), "store 9 stream must not receive another store's event");
    }

    @Test
    void ownerWithSeveralStoresGetsEventsForAnyOfThem() {
        TestStreamService svc = new TestStreamService();
        svc.open(1L, Set.of(7L, 8L));
        CapturingEmitter e = svc.made.get(0);

        svc.publishNewOrder(8L, 200L, 200L);

        assertTrue(e.text().contains("\"storeId\":8"), "multi store owner gets an event for store 8");
    }

    @Test
    void capsConnectionsPerUserAndEvictsTheOldest() {
        TestStreamService svc = new TestStreamService();
        for (int i = 0; i < 7; i++) svc.open(1L, Set.of(7L));
        assertEquals(5, svc.connectionCount(1L), "at most five streams per user");
        assertEquals(5, svc.connectionCount(), "no stray registrations");
    }

    @Test
    void removesAStreamWhoseClientHasGoneOnTheNextSend() {
        TestStreamService svc = new TestStreamService();
        svc.open(1L, Set.of(7L));
        CapturingEmitter e = svc.made.get(0);
        assertEquals(1, svc.connectionCount());

        e.failing = true;                 // the client disconnected
        svc.publishNewOrder(7L, 1L, 1L);  // the failed send cleans the registration up

        assertEquals(0, svc.connectionCount(), "a dead stream is removed");
    }

    @Test
    void ignoresAnEventWithNoStoreId() {
        TestStreamService svc = new TestStreamService();
        svc.open(1L, Set.of(7L));
        CapturingEmitter e = svc.made.get(0);
        int before = e.text().length();
        svc.publishNewOrder(null, 1L, 1L);
        assertEquals(before, e.text().length(), "a null store id delivers nothing");
    }
}
