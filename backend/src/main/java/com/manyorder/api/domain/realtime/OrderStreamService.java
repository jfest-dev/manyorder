package com.manyorder.api.domain.realtime;

import java.util.Queue;
import java.util.Set;
import java.util.concurrent.ArrayBlockingQueue;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ConcurrentLinkedQueue;
import java.util.concurrent.CopyOnWriteArrayList;
import java.util.concurrent.Executors;
import java.util.concurrent.RejectedExecutionException;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.ThreadPoolExecutor;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.concurrent.atomic.AtomicInteger;

import org.springframework.http.MediaType;
import org.springframework.stereotype.Service;
import org.springframework.transaction.event.TransactionPhase;
import org.springframework.transaction.event.TransactionalEventListener;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;

import jakarta.annotation.PostConstruct;
import jakarta.annotation.PreDestroy;

/**
 * The single place that holds live "new order" streams and pushes a tiny event to
 * the merchant screens allowed to see each store. All of the Server Sent Events
 * transport lives here on purpose: a later multi instance move (for example
 * Postgres LISTEN/NOTIFY) would replace only this class. Open streams use the
 * async servlet path, so they do not each hold a request worker thread.
 *
 * Writes to a client are blocking, so one stalled client (a sleeping phone, a dead
 * connection) must never delay anyone else. A single scheduler only fires the
 * heartbeat tick; it writes to no one. Both the heartbeat and the new-order fan out
 * hand each registration its own task on a small bounded worker pool, so one slow
 * client ties up at most one worker, not everyone's events and heartbeats. Each
 * registration drains its own pending queue one send at a time, so a client's events
 * keep their order and a heartbeat never interleaves with an event for that client.
 * When the worker queue is full the single send is dropped and that registration is
 * removed; the client reconnects and refreshes, and the caller is never blocked.
 *
 * Today this is an in memory registry on a single instance, which is correct for one
 * backend. If two instances ever run, an order created on instance A would not reach
 * a stream held by instance B; the slow unseen count fallback still heals the badge,
 * and LISTEN/NOTIFY is the smallest later fix. Not built here.
 */
@Service
public class OrderStreamService {

    /** How long one stream may stay open before the client reconnects. The edge
     *  proxy (Railway) force closes an HTTP request near 15 minutes, which simply
     *  triggers the client's reconnect; this ceiling sits above that. */
    private static final long EMITTER_TIMEOUT_MS = 25 * 60 * 1000L;
    /** Heartbeat spacing, kept under the strictest edge idle timeout (Railway ~60s,
     *  Cloudflare ~100 to 125s) so a quiet stream is never seen as idle. */
    private static final long HEARTBEAT_MS = 25 * 1000L;
    /** Most concurrent streams one user (several tabs) may hold; oldest is evicted. */
    private static final int MAX_PER_USER = 5;
    /** Worker threads that do the blocking client writes. */
    private static final int WORKER_THREADS = 4;
    /** Bounded backlog of pending send tasks; a full queue drops and removes a client. */
    private static final int WORKER_QUEUE_CAPACITY = 1000;

    private final ConcurrentHashMap<Long, CopyOnWriteArrayList<Registration>> byUser = new ConcurrentHashMap<>();
    private ScheduledExecutorService scheduler;
    private ThreadPoolExecutor workers;

    /** One open stream: its emitter, the stores it may see, and its own ordered
     *  outbox drained one send at a time so this client never blocks another. */
    private static final class Registration {
        final Long userId;
        final SseEmitter emitter;
        final Set<Long> storeIds;
        final Queue<SseEmitter.SseEventBuilder> pending = new ConcurrentLinkedQueue<>();
        final AtomicBoolean draining = new AtomicBoolean(false);
        Registration(Long userId, SseEmitter emitter, Set<Long> storeIds) {
            this.userId = userId;
            this.emitter = emitter;
            this.storeIds = storeIds;
        }
    }

    @PostConstruct
    void start() {
        scheduler = Executors.newSingleThreadScheduledExecutor(r -> daemon(r, "order-stream-heartbeat"));
        AtomicInteger n = new AtomicInteger(1);
        workers = new ThreadPoolExecutor(
                WORKER_THREADS, WORKER_THREADS, 0L, TimeUnit.MILLISECONDS,
                new ArrayBlockingQueue<>(WORKER_QUEUE_CAPACITY),
                r -> daemon(r, "order-stream-worker-" + n.getAndIncrement()));
        // The tick only enqueues per client heartbeat tasks; it never writes itself.
        scheduler.scheduleAtFixedRate(this::heartbeatTick, HEARTBEAT_MS, HEARTBEAT_MS, TimeUnit.MILLISECONDS);
    }

    @PreDestroy
    void stop() {
        if (scheduler != null) scheduler.shutdownNow();
        if (workers != null) workers.shutdownNow();
        byUser.values().forEach(list -> list.forEach(reg -> complete(reg.emitter)));
        byUser.clear();
    }

    private static Thread daemon(Runnable r, String name) {
        Thread t = new Thread(r, name);
        t.setDaemon(true);
        return t;
    }

    /** Open a stream for a user, limited to the stores they may see. */
    public SseEmitter open(Long userId, Set<Long> storeIds) {
        SseEmitter emitter = createEmitter();
        Registration reg = new Registration(userId, emitter, Set.copyOf(storeIds));
        CopyOnWriteArrayList<Registration> list = byUser.computeIfAbsent(userId, k -> new CopyOnWriteArrayList<>());
        list.add(reg);
        // Cap concurrent streams per user: drop the oldest beyond the cap.
        while (list.size() > MAX_PER_USER) {
            Registration oldest = list.remove(0);
            complete(oldest.emitter);
        }
        emitter.onCompletion(() -> remove(reg));
        emitter.onTimeout(() -> { complete(emitter); remove(reg); });
        emitter.onError(e -> remove(reg));
        // An opening comment plus a reconnect floor, so proxies flush and the client
        // has a retry baseline. Goes through the same per client outbox as everything.
        enqueue(reg, SseEmitter.event().comment("connected").reconnectTime(5000));
        return emitter;
    }

    /** Fan a new order signal out to every open stream allowed to see that store.
     *  Non blocking: each client's send is handed to the worker pool as its own
     *  task, so one stuck client cannot delay the others or the caller. */
    public void publishNewOrder(Long storeId, Long orderId, Long orderNumber) {
        if (storeId == null) return;
        String data = "{\"storeId\":" + storeId + ",\"orderId\":" + orderId + ",\"orderNumber\":" + orderNumber + "}";
        byUser.forEach((userId, list) -> list.forEach(reg -> {
            if (reg.storeIds.contains(storeId)) {
                enqueue(reg, SseEmitter.event().name("new-order").data(data, MediaType.APPLICATION_JSON));
            }
        }));
    }

    /**
     * Deliver only after the order's transaction commits, so the row is visible when
     * the screen reloads. Enqueuing is non blocking (the writes happen on the worker
     * pool), and the whole thing is guarded, so a delivery problem can never slow down
     * or fail placing an order.
     */
    @TransactionalEventListener(phase = TransactionPhase.AFTER_COMMIT)
    public void onNewOrder(NewOrderCreatedEvent event) {
        try {
            publishNewOrder(event.storeId(), event.orderId(), event.orderNumber());
        } catch (Exception ignored) {
            // A delivery problem must never ripple back into the committed order.
        }
    }

    /** Overridable so tests can observe what is written without a servlet handler. */
    protected SseEmitter createEmitter() {
        return new SseEmitter(EMITTER_TIMEOUT_MS);
    }

    /** Overridable so tests can drive the queue full path deterministically. */
    protected void executeOnWorker(Runnable task) {
        workers.execute(task);
    }

    /** The heartbeat tick: enqueue one heartbeat per client, never write here. */
    private void heartbeatTick() {
        byUser.forEach((userId, list) -> list.forEach(reg -> enqueue(reg, SseEmitter.event().comment("hb"))));
    }

    /** Append to a client's outbox and make sure it is being drained. */
    private void enqueue(Registration reg, SseEmitter.SseEventBuilder event) {
        reg.pending.add(event);
        scheduleDrain(reg);
    }

    /** Schedule one drain task for a client if it is not already draining. A full
     *  worker queue drops this client's pending sends and removes it (it reconnects). */
    private void scheduleDrain(Registration reg) {
        if (reg.draining.compareAndSet(false, true)) {
            try {
                executeOnWorker(() -> drain(reg));
            } catch (RejectedExecutionException rejected) {
                reg.draining.set(false);
                reg.pending.clear();
                complete(reg.emitter);
                remove(reg);
            }
        }
    }

    /** Drain one client's outbox in order, under its own lock so a heartbeat and an
     *  event for this client never interleave. A failed write means the client is
     *  gone: stop, complete and remove it. Runs on a worker thread. */
    private void drain(Registration reg) {
        try {
            synchronized (reg) {
                SseEmitter.SseEventBuilder event;
                while ((event = reg.pending.poll()) != null) {
                    try {
                        reg.emitter.send(event);
                    } catch (Exception e) {
                        reg.pending.clear();
                        complete(reg.emitter);
                        remove(reg);
                        return;
                    }
                }
            }
        } finally {
            reg.draining.set(false);
            // An item added between the empty poll and resetting the flag would be
            // left unsent, so re-check and reschedule if needed.
            if (!reg.pending.isEmpty()) scheduleDrain(reg);
        }
    }

    private void complete(SseEmitter emitter) {
        try { emitter.complete(); } catch (Exception ignored) { /* already closed */ }
    }

    private void remove(Registration reg) {
        CopyOnWriteArrayList<Registration> list = byUser.get(reg.userId);
        if (list != null) {
            list.remove(reg);
            if (list.isEmpty()) byUser.remove(reg.userId, list);
        }
    }

    // ---- Visible for tests ----
    int connectionCount() {
        return byUser.values().stream().mapToInt(CopyOnWriteArrayList::size).sum();
    }

    int connectionCount(Long userId) {
        CopyOnWriteArrayList<Registration> list = byUser.get(userId);
        return list == null ? 0 : list.size();
    }
}
